import { authorizedHeaders } from "./api-auth";
import { apiBase } from "./config";
import type { ActiveOrg } from "./membership-state";
import { orgApiPath } from "./paths";
import type { PolicyDenial } from "./policy-denials";

/** The refused calls of an organization the signed-in person may see: all of them for an owner, their own for a member. */
export async function fetchPolicyDenials(org: ActiveOrg): Promise<PolicyDenial[]> {
  const response = await fetch(`${apiBase}${orgApiPath(org.tenantId, "/policy/denials")}`, { headers: await authorizedHeaders() });
  if (!response.ok) throw new Error(`The policy log could not be read (HTTP ${response.status}).`);
  const body = (await response.json()) as { denials: PolicyDenial[] };
  return body.denials;
}
