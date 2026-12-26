import type { Context } from "hono";
import type { PolicyDenialReader } from "../../policy/dogwood/policy-denial-store.ts";
import { isRefusal, pathParameter, resolveUserPrincipal, type UserPrincipalDependencies } from "../user-principal.ts";

/** What the policy denial route depends on. */
export interface PolicyDenialRouteDependencies extends UserPrincipalDependencies {
	policyDenials: PolicyDenialReader;
}

/** The most refusals one answer carries. */
export const POLICY_DENIAL_PAGE_LIMIT = 100;

/** One refusal as the API shows it. */
export interface PolicyDenialResponseItem {
	denial_id: string;
	bot_id: string;
	channel_id: string;
	turn_id: string;
	acting_user: string;
	layer: "operator" | "access";
	tool_name: string;
	rule_identifiers: readonly string[];
	reason: string;
	occurred_at: string;
}

/**
 * GET /orgs/{tenant_id}/policy/denials: the calls the policy has refused lately. An owner sees every refusal in the
 * organization; a member sees only the refusals of calls made on their own behalf.
 */
export async function listPolicyDenialsHandler(c: Context, deps: PolicyDenialRouteDependencies): Promise<Response> {
	const principal = await resolveUserPrincipal(c, deps);
	if (isRefusal(principal)) return principal;
	if (principal.userId === null) return c.json({ detail: "user credential required" }, 403);
	const tenantId = pathParameter(c, "tenant_id");
	const denials = await deps.policyDenials.list(tenantId, {
		limit: POLICY_DENIAL_PAGE_LIMIT,
		...(principal.role === "owner" ? {} : { actingUser: principal.userId }),
	});
	const items: PolicyDenialResponseItem[] = denials.map((denial) => ({
		denial_id: denial.denialId,
		bot_id: denial.botId,
		channel_id: denial.channelId,
		turn_id: denial.turnId,
		acting_user: denial.actingUser,
		layer: denial.layer,
		tool_name: denial.toolName,
		rule_identifiers: denial.ruleIdentifiers,
		reason: denial.reason,
		occurred_at: new Date(denial.occurredAtMilliseconds).toISOString(),
	}));
	const response = c.json({ denials: items }, 200);
	response.headers.set("Cache-Control", "private, no-store");
	return response;
}
