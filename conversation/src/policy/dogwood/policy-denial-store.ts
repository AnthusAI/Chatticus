import { type AttributeValue, DynamoDBClient, PutItemCommand, QueryCommand, UpdateItemCommand } from "@aws-sdk/client-dynamodb";

/** One call the policy refused, as the owner's policy panel shows it. It never holds the call's arguments. */
export type PolicyDenial = {
	readonly denialId: string;
	readonly botId: string;
	readonly channelId: string;
	readonly turnId: string;
	readonly actingUser: string;
	readonly layer: "operator" | "access";
	readonly toolName: string;
	readonly ruleIdentifiers: readonly string[];
	readonly reason: string;
	readonly occurredAtMilliseconds: number;
};

/** Where refusals are written when they happen. A failure to write must never change the refusal. */
export interface PolicyDenialRecorder {
	record(tenantId: string, denial: PolicyDenial): Promise<void>;
}

/** Where refusals are read for the policy panel. */
export interface PolicyDenialReader {
	/** The newest refusals of an organization, optionally only those of one acting user. */
	list(tenantId: string, options: { readonly actingUser?: string; readonly limit: number }): Promise<readonly PolicyDenial[]>;
}

/** The most refusals one turn can write, so a turn that is refused over and over cannot fill the log. */
export const POLICY_DENIAL_LIMIT_PER_TURN = 20;

/** How long a refusal stays readable. */
export const POLICY_DENIAL_RETENTION_SECONDS = 30 * 24 * 60 * 60;

const partitionKeyOf = (tenantId: string): string => `${tenantId}#policy-denials`;
const memberPartitionKeyOf = (tenantId: string, actingUser: string): string => `${tenantId}#policy-denials#user#${actingUser}`;
const sortKeyOf = (denial: PolicyDenial): string => `DN#${String(denial.occurredAtMilliseconds).padStart(15, "0")}#${denial.denialId}`;

/** Refusals in the messaging table, newest first when read, expiring by the table's time to live. */
export class DynamoPolicyDenialStore implements PolicyDenialRecorder, PolicyDenialReader {
	private readonly client: DynamoDBClient;
	private readonly tableName: string;

	constructor(client: DynamoDBClient, tableName: string) {
		this.client = client;
		this.tableName = tableName;
	}

	async record(tenantId: string, denial: PolicyDenial): Promise<void> {
		if (!(await this.takeTurnAllowance(tenantId, denial))) return;
		const expiresAt = String(Math.floor(denial.occurredAtMilliseconds / 1000) + POLICY_DENIAL_RETENTION_SECONDS);
		const attributes = {
			sk: { S: sortKeyOf(denial) },
			denial_id: { S: denial.denialId },
			bot_id: { S: denial.botId },
			channel_id: { S: denial.channelId },
			turn_id: { S: denial.turnId },
			acting_user: { S: denial.actingUser },
			layer: { S: denial.layer },
			tool_name: { S: denial.toolName },
			rule_identifiers: { L: denial.ruleIdentifiers.map((identifier) => ({ S: identifier })) },
			reason: { S: denial.reason },
			occurred_at_milliseconds: { N: String(denial.occurredAtMilliseconds) },
			expires_at: { N: expiresAt },
		};
		await this.client.send(new PutItemCommand({ TableName: this.tableName, Item: { pk: { S: partitionKeyOf(tenantId) }, ...attributes } }));
		if (denial.actingUser !== "") {
			await this.client.send(
				new PutItemCommand({ TableName: this.tableName, Item: { pk: { S: memberPartitionKeyOf(tenantId, denial.actingUser) }, ...attributes } }),
			);
		}
	}

	private async takeTurnAllowance(tenantId: string, denial: PolicyDenial): Promise<boolean> {
		try {
			await this.client.send(
				new UpdateItemCommand({
					TableName: this.tableName,
					Key: { pk: { S: `${tenantId}#policy-denial-counts` }, sk: { S: `TURN#${denial.turnId}` } },
					UpdateExpression: "ADD denial_count :one SET expires_at = :expiresAt",
					ConditionExpression: "attribute_not_exists(denial_count) OR denial_count < :limit",
					ExpressionAttributeValues: {
						":one": { N: "1" },
						":limit": { N: String(POLICY_DENIAL_LIMIT_PER_TURN) },
						":expiresAt": { N: String(Math.floor(denial.occurredAtMilliseconds / 1000) + POLICY_DENIAL_RETENTION_SECONDS) },
					},
				}),
			);
			return true;
		} catch (error) {
			if (error instanceof Error && error.name === "ConditionalCheckFailedException") return false;
			throw error;
		}
	}

	async list(tenantId: string, options: { readonly actingUser?: string; readonly limit: number }): Promise<readonly PolicyDenial[]> {
		const denials: PolicyDenial[] = [];
		let exclusiveStartKey: Record<string, AttributeValue> | undefined;
		do {
			const response = await this.client.send(
				new QueryCommand({
					TableName: this.tableName,
					KeyConditionExpression: "pk = :pk AND begins_with(sk, :prefix)",
					ExpressionAttributeValues: { ":pk": { S: options.actingUser === undefined ? partitionKeyOf(tenantId) : memberPartitionKeyOf(tenantId, options.actingUser) }, ":prefix": { S: "DN#" } },
					Limit: options.limit,
					ScanIndexForward: false,
					ExclusiveStartKey: exclusiveStartKey,
				}),
			);
			for (const item of response.Items ?? []) {
				const actingUser = item["acting_user"]?.S ?? "";
				denials.push({
					denialId: item["denial_id"]?.S ?? "",
					botId: item["bot_id"]?.S ?? "",
					channelId: item["channel_id"]?.S ?? "",
					turnId: item["turn_id"]?.S ?? "",
					actingUser,
					layer: item["layer"]?.S === "access" ? "access" : "operator",
					toolName: item["tool_name"]?.S ?? "",
					ruleIdentifiers: (item["rule_identifiers"]?.L ?? []).flatMap((entry) => (entry.S === undefined ? [] : [entry.S])),
					reason: item["reason"]?.S ?? "",
					occurredAtMilliseconds: Number(item["occurred_at_milliseconds"]?.N ?? "0"),
				});
				if (denials.length >= options.limit) return denials;
			}
			exclusiveStartKey = response.LastEvaluatedKey;
		} while (exclusiveStartKey !== undefined);
		return denials;
	}
}

/** Refusals held in memory, for scenarios and unit tests. */
export class InMemoryPolicyDenialStore implements PolicyDenialRecorder, PolicyDenialReader {
	private readonly denialsByTenant = new Map<string, PolicyDenial[]>();
	failRecords = false;

	async record(tenantId: string, denial: PolicyDenial): Promise<void> {
		if (this.failRecords) throw new Error("The denial store is unavailable.");
		const turnCount = (this.denialsByTenant.get(tenantId) ?? []).filter((existing) => existing.turnId === denial.turnId).length;
		if (turnCount >= POLICY_DENIAL_LIMIT_PER_TURN) return;
		this.denialsByTenant.set(tenantId, [...(this.denialsByTenant.get(tenantId) ?? []), denial]);
	}

	async list(tenantId: string, options: { readonly actingUser?: string; readonly limit: number }): Promise<readonly PolicyDenial[]> {
		return [...(this.denialsByTenant.get(tenantId) ?? [])]
			.filter((denial) => options.actingUser === undefined || denial.actingUser === options.actingUser)
			.sort((left, right) => right.occurredAtMilliseconds - left.occurredAtMilliseconds)
			.slice(0, options.limit);
	}
}
