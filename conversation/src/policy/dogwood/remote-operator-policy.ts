import type { OperatorPolicyLayer } from "../../pi/gate.ts";
import type { OperatorPolicyVerdict } from "./operator-policy-decider.ts";

/** The reason given when the container cannot get an answer from the host. */
export const HOST_POLICY_UNREACHABLE_REASON = "Blocked by organization policy: the host's policy could not be reached.";

/** Where and as whom a container asks the host to decide. */
export type RemoteOperatorPolicyOptions = {
	/** The model gateway base address of the turn, ending in `/model-gateway/v1`. */
	readonly gatewayBaseUrl: string;
	/** Resolves the turn-bound gateway token each time a request is sent. */
	readonly tokenProvider: () => Promise<string>;
	readonly fetch?: typeof fetch;
	readonly timeoutMilliseconds?: number;
};

const DEFAULT_TIMEOUT_MILLISECONDS = 10_000;

/**
 * The operator layer as a container sees it: every call is decided by the host, which holds the policy and the history.
 * A call the host cannot be asked about, or answers with anything but a clear verdict, is denied.
 */
export class RemoteOperatorPolicyLayer implements OperatorPolicyLayer {
	private readonly options: RemoteOperatorPolicyOptions;

	constructor(options: RemoteOperatorPolicyOptions) {
		this.options = options;
	}

	async decide(toolName: string, toolArguments: Readonly<Record<string, string>>): Promise<OperatorPolicyVerdict> {
		const unreachable: OperatorPolicyVerdict = { allowed: false, reason: HOST_POLICY_UNREACHABLE_REASON, ruleIdentifiers: [] };
		try {
			const response = await (this.options.fetch ?? fetch)(`${this.options.gatewayBaseUrl}/policy/decide`, {
				method: "POST",
				headers: { "content-type": "application/json", authorization: `Bearer ${await this.options.tokenProvider()}` },
				body: JSON.stringify({ tool_name: toolName, arguments: toolArguments }),
				signal: AbortSignal.timeout(this.options.timeoutMilliseconds ?? DEFAULT_TIMEOUT_MILLISECONDS),
			});
			if (response.status !== 200) return unreachable;
			const answer = (await response.json()) as { allowed?: unknown; reason?: unknown; rule_identifiers?: unknown };
			if (answer.allowed === true) return { allowed: true };
			if (answer.allowed === false && typeof answer.reason === "string") {
				const ruleIdentifiers = Array.isArray(answer.rule_identifiers) ? answer.rule_identifiers.filter((entry): entry is string => typeof entry === "string") : [];
				return { allowed: false, reason: answer.reason, ruleIdentifiers };
			}
			return unreachable;
		} catch {
			return unreachable;
		}
	}
}
