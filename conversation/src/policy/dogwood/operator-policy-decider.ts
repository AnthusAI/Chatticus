import { isDogwoodTrap, loadDogwoodModule, markDogwoodModuleTrapped } from "./dogwood-module.ts";
import { PLATFORM_OPERATOR_POLICY_SOURCE, ruleIdentifiersOf } from "./operator-policy.ts";
import {
	POLICY_HISTORY_WINDOW_SECONDS,
	type PolicyHistoryScope,
	type PolicyHistoryStore,
} from "./policy-history-store.ts";
import { actionIdentifierOfTool, buildToolActionSchema, DOGWOOD_TOOL_INPUT_FIELDS, contextInputOfCall, loggedInputOfCall, type OperatorFacts, operatorContextOf, POLICY_NAMESPACE } from "./tool-action-schema.ts";
import type { PolicyDenialRecorder } from "./policy-denial-store.ts";
import { recordOperatorPolicyUnavailableMetric } from "../../turn/turn-outcome-metric.ts";

/** The answer of the operator policy for one tool call. */
export type OperatorPolicyVerdict =
	| { readonly allowed: true }
	| { readonly allowed: false; readonly reason: string; readonly ruleIdentifiers: readonly string[] };

/** What the operator policy needs to decide the calls of one turn. */
export type OperatorPolicyDeciderDependencies = {
	readonly store: PolicyHistoryStore;
	readonly scope: PolicyHistoryScope;
	readonly turnId: string;
	readonly now: () => Date;
	readonly newEventIdentifier: () => string;
	/** Who the run acts for, read again for every call because membership can change while a turn runs. */
	readonly resolveFacts: () => Promise<OperatorFacts>;
	readonly policySource?: string;
	/** Where each refusal is written for the owner's policy panel. Optional; a failure to write it never changes the refusal. */
	readonly denials?: PolicyDenialRecorder;
	readonly newDenialIdentifier?: () => string;
};

/** What the denial log says in place of a tool name the policy does not know, because that name came from the model or a container. */
export const UNKNOWN_TOOL_NAME_IN_DENIAL_LOG = "unknown_tool";

/** The reason given when the policy could not reach a decision. */
export const POLICY_UNAVAILABLE_REASON = "Blocked by organization policy: the policy could not be evaluated, so the call was not allowed.";

/** The reason given when a tool has no entry in the action schema. */
export const POLICY_UNKNOWN_TOOL_REASON = "Blocked by organization policy: this tool is not covered by the policy.";

const blockedByRuleReason = (ruleIdentifiers: readonly string[]): string =>
	`Blocked by organization policy rule ${ruleIdentifiers.map((identifier) => `"${identifier}"`).join(", ")}.`;

const REPLAY_FACTS: OperatorFacts = { actingUser: "", organization: "", role: "", bot: "", channel: "", turn: "" };

type LiveAuthorizer = InstanceType<ReturnType<typeof loadDogwoodModule>["DogwoodAuthorizer"]>;

/**
 * The operator layer of Dogwood for one turn: it holds one live authorizer, rebuilt from the conversation's recorded
 * history the first time it is asked, and records every call it decides. Anything that stops it from reaching a decision
 * is a denial, never an allowance.
 */
export class OperatorPolicyDecider {
	private readonly policySource: string;
	private readonly ruleIdentifiers: readonly string[];
	private authorizer: Promise<LiveAuthorizer> | null = null;
	private lastTimestampSeconds = 0;

	private readonly dependencies: OperatorPolicyDeciderDependencies;

	constructor(dependencies: OperatorPolicyDeciderDependencies) {
		this.dependencies = dependencies;
		this.policySource = dependencies.policySource ?? PLATFORM_OPERATOR_POLICY_SOURCE;
		this.ruleIdentifiers = ruleIdentifiersOf(this.policySource);
	}

	/**
	 * Decide one tool call and record it in the conversation's history.
	 *
	 * @param toolName The tool the model called.
	 * @param toolArguments The call's arguments, all strings.
	 * @returns Allowed, or denied with the reason and the ids of the rules that decided.
	 */
	async decide(toolName: string, toolArguments: Readonly<Record<string, string>>): Promise<OperatorPolicyVerdict> {
		const verdict = await this.decideWithoutRecordingDenial(toolName, toolArguments);
		if (!verdict.allowed) await this.recordDenial(toolName, verdict);
		return verdict;
	}

	private async recordDenial(toolName: string, verdict: Extract<OperatorPolicyVerdict, { allowed: false }>): Promise<void> {
		const { denials, newDenialIdentifier, scope, turnId, now } = this.dependencies;
		if (denials === undefined || newDenialIdentifier === undefined) return;
		try {
			const actingUser = await this.dependencies.resolveFacts().then((facts) => facts.actingUser, () => "");
			await denials.record(scope.tenantId, {
				denialId: newDenialIdentifier(),
				botId: scope.botId,
				channelId: scope.channelId,
				turnId,
				actingUser,
				layer: "operator",
				toolName: Object.hasOwn(DOGWOOD_TOOL_INPUT_FIELDS, toolName) ? toolName : UNKNOWN_TOOL_NAME_IN_DENIAL_LOG,
				ruleIdentifiers: verdict.ruleIdentifiers,
				reason: verdict.reason,
				occurredAtMilliseconds: now().getTime(),
			});
		} catch (error) {
			console.error(JSON.stringify({ event: "policy_denial_record_error", turn_id: turnId, error: String(error) }));
		}
	}

	private async decideWithoutRecordingDenial(toolName: string, toolArguments: Readonly<Record<string, string>>): Promise<OperatorPolicyVerdict> {
		const input = contextInputOfCall(toolName, toolArguments);
		const loggedInput = loggedInputOfCall(toolName, toolArguments);
		if (input === null || loggedInput === null) return { allowed: false, reason: POLICY_UNKNOWN_TOOL_REASON, ruleIdentifiers: [] };
		try {
			const authorizer = await this.liveAuthorizer();
			const facts = await this.dependencies.resolveFacts();
			const occurredAt = this.dependencies.now();
			const timestampSeconds = Math.max(Math.floor(occurredAt.getTime() / 1000), this.lastTimestampSeconds);
			this.lastTimestampSeconds = timestampSeconds;
			const decision = authorizer.isAuthorized(this.eventOf(toolName, input, loggedInput, timestampSeconds, facts));
			await this.dependencies.store.append(this.dependencies.scope, {
				eventId: this.dependencies.newEventIdentifier(),
				actionName: toolName,
				input: loggedInput,
				occurredAtMilliseconds: Math.max(occurredAt.getTime(), timestampSeconds * 1000),
			});
			if (decision !== undefined && decision.errors.length > 0) {
				console.error(JSON.stringify({ event: "operator_policy_rule_error", turn_id: this.dependencies.turnId, tool: toolName, errors: decision.errors.length }));
				recordOperatorPolicyUnavailableMetric();
				return { allowed: false, reason: POLICY_UNAVAILABLE_REASON, ruleIdentifiers: [] };
			}
			if (decision === undefined || !decision.allowed) {
				const ruleIdentifiers = (decision?.determining_rules ?? []).flatMap((index) => this.ruleIdentifiers[index] ?? []);
				return { allowed: false, reason: ruleIdentifiers.length === 0 ? POLICY_UNAVAILABLE_REASON : blockedByRuleReason(ruleIdentifiers), ruleIdentifiers };
			}
			return { allowed: true };
		} catch (error) {
			if (isDogwoodTrap(error)) markDogwoodModuleTrapped();
			console.error(JSON.stringify({ event: "operator_policy_error", turn_id: this.dependencies.turnId, error: String(error) }));
			recordOperatorPolicyUnavailableMetric();
			return { allowed: false, reason: POLICY_UNAVAILABLE_REASON, ruleIdentifiers: [] };
		}
	}

	/** Release the authorizer's memory. The decider rebuilds it if it is asked again. */
	async dispose(): Promise<void> {
		const authorizer = this.authorizer;
		this.authorizer = null;
		if (authorizer !== null) (await authorizer.catch(() => null))?.free();
	}

	private liveAuthorizer(): Promise<LiveAuthorizer> {
		this.authorizer ??= this.buildAuthorizerFromHistory().catch((error: unknown) => {
			this.authorizer = null;
			throw error;
		});
		return this.authorizer;
	}

	private async buildAuthorizerFromHistory(): Promise<LiveAuthorizer> {
		const { DogwoodAuthorizer } = loadDogwoodModule();
		const authorizer = new DogwoodAuthorizer(this.policySource, buildToolActionSchema());
		try {
			const windowStart = this.dependencies.now().getTime() - POLICY_HISTORY_WINDOW_SECONDS * 1000;
			for (const recorded of await this.dependencies.store.readSince(this.dependencies.scope, windowStart)) {
				if (!Object.hasOwn(DOGWOOD_TOOL_INPUT_FIELDS, recorded.actionName)) continue;
				const timestampSeconds = Math.max(Math.floor(recorded.occurredAtMilliseconds / 1000), this.lastTimestampSeconds);
				this.lastTimestampSeconds = timestampSeconds;
				authorizer.isAuthorized(this.eventOf(recorded.actionName, recorded.input, recorded.input, timestampSeconds, null));
			}
		} catch (error) {
			authorizer.free();
			throw error;
		}
		return authorizer;
	}

	private eventOf(toolName: string, input: Readonly<Record<string, string>>, loggedInput: Readonly<Record<string, string>>, timestampSeconds: number, facts: OperatorFacts | null) {
		const principal = { type: `${POLICY_NAMESPACE}::Agent`, id: this.dependencies.scope.botId };
		const resource = { type: `${POLICY_NAMESPACE}::Procedure`, id: this.dependencies.turnId };
		return {
			action: actionIdentifierOfTool(toolName),
			kind: "request",
			timestamp: timestampSeconds,
			principal,
			resource,
			logged: { input: { ...loggedInput } },
			context: { input: { ...input }, operator: operatorContextOf(facts ?? REPLAY_FACTS) },
			entities: [principal, resource],
		};
	}
}
