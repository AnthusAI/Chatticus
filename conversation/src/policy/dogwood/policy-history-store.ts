import { DynamoDBClient, PutItemCommand, QueryCommand, type AttributeValue } from "@aws-sdk/client-dynamodb";

/** One tool call as policy history keeps it. */
export type PolicyHistoryEvent = {
	readonly eventId: string;
	readonly actionName: string;
	readonly input: Readonly<Record<string, string>>;
	readonly occurredAtMilliseconds: number;
};

/** The conversation whose tool calls one policy history covers. */
export type PolicyHistoryScope = {
	readonly tenantId: string;
	readonly botId: string;
	readonly channelId: string;
};

/** How long a history event stays readable and stored: Dogwood's longest default window. */
export const POLICY_HISTORY_WINDOW_SECONDS = 24 * 60 * 60;

/** Storage for the tool calls a policy decides over. */
export interface PolicyHistoryStore {
	/** The events at or after the given time, oldest first. */
	readSince(scope: PolicyHistoryScope, sinceMilliseconds: number): Promise<readonly PolicyHistoryEvent[]>;
	/** Record one event. */
	append(scope: PolicyHistoryScope, event: PolicyHistoryEvent): Promise<void>;
}

const partitionKeyOf = (scope: PolicyHistoryScope): string => `${scope.tenantId}#policy-history#${scope.botId}#${scope.channelId}`;
const sortKeyOf = (event: PolicyHistoryEvent): string => `EV#${String(event.occurredAtMilliseconds).padStart(15, "0")}#${event.eventId}`;
const sortKeyFloorOf = (milliseconds: number): string => `EV#${String(Math.max(0, milliseconds)).padStart(15, "0")}`;

/** Policy history in the messaging table, expiring by the table's time to live a day after each event stops mattering. */
export class DynamoPolicyHistoryStore implements PolicyHistoryStore {
	private readonly client: DynamoDBClient;
	private readonly tableName: string;

	constructor(client: DynamoDBClient, tableName: string) {
		this.client = client;
		this.tableName = tableName;
	}

	async readSince(scope: PolicyHistoryScope, sinceMilliseconds: number): Promise<readonly PolicyHistoryEvent[]> {
		const events: PolicyHistoryEvent[] = [];
		let exclusiveStartKey: Record<string, AttributeValue> | undefined;
		do {
			const response = await this.client.send(
				new QueryCommand({
					TableName: this.tableName,
					KeyConditionExpression: "pk = :pk AND sk >= :floor",
					ExpressionAttributeValues: { ":pk": { S: partitionKeyOf(scope) }, ":floor": { S: sortKeyFloorOf(sinceMilliseconds) } },
					ConsistentRead: true,
					ExclusiveStartKey: exclusiveStartKey,
				}),
			);
			for (const item of response.Items ?? []) {
				events.push({
					eventId: item["event_id"]?.S ?? "",
					actionName: item["action_name"]?.S ?? "",
					input: JSON.parse(item["input_json"]?.S ?? "{}") as Record<string, string>,
					occurredAtMilliseconds: Number(item["occurred_at_milliseconds"]?.N ?? "0"),
				});
			}
			exclusiveStartKey = response.LastEvaluatedKey;
		} while (exclusiveStartKey !== undefined);
		return events;
	}

	async append(scope: PolicyHistoryScope, event: PolicyHistoryEvent): Promise<void> {
		await this.client.send(
			new PutItemCommand({
				TableName: this.tableName,
				Item: {
					pk: { S: partitionKeyOf(scope) },
					sk: { S: sortKeyOf(event) },
					event_id: { S: event.eventId },
					action_name: { S: event.actionName },
					input_json: { S: JSON.stringify(event.input) },
					occurred_at_milliseconds: { N: String(event.occurredAtMilliseconds) },
					expires_at: { N: String(Math.floor(event.occurredAtMilliseconds / 1000) + 2 * POLICY_HISTORY_WINDOW_SECONDS) },
				},
			}),
		);
	}
}

/** Policy history held in memory, for scenarios and unit tests. */
export class InMemoryPolicyHistoryStore implements PolicyHistoryStore {
	private readonly eventsByPartition = new Map<string, PolicyHistoryEvent[]>();
	failAppends = false;

	async readSince(scope: PolicyHistoryScope, sinceMilliseconds: number): Promise<readonly PolicyHistoryEvent[]> {
		return (this.eventsByPartition.get(partitionKeyOf(scope)) ?? []).filter((event) => event.occurredAtMilliseconds >= sinceMilliseconds);
	}

	async append(scope: PolicyHistoryScope, event: PolicyHistoryEvent): Promise<void> {
		if (this.failAppends) throw new Error("The policy history store is unavailable.");
		const partition = partitionKeyOf(scope);
		this.eventsByPartition.set(partition, [...(this.eventsByPartition.get(partition) ?? []), event].sort(
			(left, right) => left.occurredAtMilliseconds - right.occurredAtMilliseconds,
		));
	}
}
