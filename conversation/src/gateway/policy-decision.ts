import type { Context } from "hono";
import { z } from "zod";
import { operatorFactsResolver } from "../policy/dogwood/operator-facts.ts";
import { OperatorPolicyDecider, POLICY_UNAVAILABLE_REASON } from "../policy/dogwood/operator-policy-decider.ts";
import { admitGatewayToken, type ModelGatewayDependencies } from "./model-gateway.ts";

/** What a container sends to have one tool call decided. */
export const policyDecisionRequestSchema = z.object({
	tool_name: z.string().min(1).max(200),
	arguments: z.record(z.string(), z.string()),
});

/** What the host answers: allowed, or denied with the reason and the rules that decided. */
export type PolicyDecisionResponse =
	| { readonly allowed: true }
	| { readonly allowed: false; readonly reason: string; readonly rule_identifiers: readonly string[] };

/**
 * POST /orgs/{tenant_id}/model-gateway/v1/policy/decide: the host decides one tool call of a container's turn.
 *
 * The container holds neither the operator policy nor the history, so it cannot decide for itself or record what it
 * chose. The call is authenticated by the same turn-bound token the model gateway uses, so only the owner that holds the
 * claim on a running turn can ask. A denial is a 200 with `allowed: false`; a failure to decide is a 503 the caller treats as a denial.
 *
 * @param c The request.
 * @param deps The gateway dependencies, with the policy history.
 */
export async function policyDecisionHandler(c: Context, deps: ModelGatewayDependencies): Promise<Response> {
	const admission = await admitGatewayToken(c, deps);
	if (admission instanceof Response) return admission;
	const parsed = policyDecisionRequestSchema.safeParse(await c.req.json().catch(() => null));
	if (!parsed.success) return c.json({ detail: "body must name a tool and its string arguments" }, 422);
	const { scope, turn } = admission;
	const decider = new OperatorPolicyDecider({
		store: deps.policyHistory,
		scope: { tenantId: scope.tenantId, botId: turn.botId, channelId: turn.channelId },
		turnId: scope.turnId,
		now: () => deps.clock.now(),
		newEventIdentifier: deps.newPolicyEventIdentifier,
		denials: deps.policyDenials,
		newDenialIdentifier: deps.newPolicyEventIdentifier,
		resolveFacts: operatorFactsResolver(deps.memberships, {
			tenantId: scope.tenantId,
			turnId: scope.turnId,
			botId: turn.botId,
			channelId: turn.channelId,
			promptAuthorId: turn.promptAuthorId,
		}),
	});
	try {
		const verdict = await decider.decide(parsed.data.tool_name, parsed.data.arguments);
		const answer: PolicyDecisionResponse = verdict.allowed
			? { allowed: true }
			: { allowed: false, reason: verdict.reason, rule_identifiers: verdict.ruleIdentifiers };
		if (!verdict.allowed && verdict.reason === POLICY_UNAVAILABLE_REASON) return c.json({ detail: verdict.reason }, 503);
		return c.json(answer, 200);
	} finally {
		await decider.dispose();
	}
}
