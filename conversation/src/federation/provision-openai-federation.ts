const OPENAI_ADMIN_BASE_URL = "https://api.openai.com/v1";
const OPENAI_FEDERATION_AUDIENCE = "https://api.openai.com/v1";
const PROVIDER_NAME = "chatticus-aws";
const PAGE_SIZE = 100;

export type EnvironmentFederationInput = {
	readonly environmentName: string;
	readonly issuerUrl: string;
	readonly roleArns: readonly string[];
};

export type EnvironmentFederationResult = {
	readonly environmentName: string;
	readonly identityProviderId: string;
	readonly serviceAccountId: string;
	readonly actions: readonly string[];
};

export type OpenAiAdminClient = {
	get(path: string): Promise<unknown>;
	post(path: string, body: unknown): Promise<unknown>;
	delete(path: string): Promise<unknown>;
};

type Page = { readonly data: readonly Record<string, unknown>[]; readonly has_more?: boolean; readonly last_id?: string };

export function createOpenAiAdminClient(adminKey: string, fetchImplementation: typeof fetch = fetch): OpenAiAdminClient {
	const send = async (method: string, path: string, body?: unknown): Promise<unknown> => {
		const response = await fetchImplementation(`${OPENAI_ADMIN_BASE_URL}${path}`, {
			method,
			headers: { authorization: `Bearer ${adminKey}`, "content-type": "application/json" },
			...(body === undefined ? {} : { body: JSON.stringify(body) }),
			redirect: "manual",
			signal: AbortSignal.timeout(30_000),
		});
		if (!response.ok) throw new Error(`OpenAI answered ${response.status} to ${method} ${path}.`);
		return response.json();
	};
	return { get: (path) => send("GET", path), post: (path, body) => send("POST", path, body), delete: (path) => send("DELETE", path) };
}

async function listAll(client: OpenAiAdminClient, path: string): Promise<readonly Record<string, unknown>[]> {
	const collected: Record<string, unknown>[] = [];
	let after = "";
	for (;;) {
		const separator = path.includes("?") ? "&" : "?";
		const page = (await client.get(`${path}${separator}limit=${PAGE_SIZE}${after === "" ? "" : `&after=${after}`}`)) as Page;
		collected.push(...page.data);
		if (page.has_more !== true || page.last_id === undefined) return collected;
		after = page.last_id;
	}
}

function roleNameOf(roleArn: string): string {
	return roleArn.slice(roleArn.lastIndexOf("/") + 1);
}

async function ensureIdentityProvider(client: OpenAiAdminClient, issuerUrl: string, actions: string[]): Promise<string> {
	const providers = await listAll(client, "/organization/workload_identity_providers");
	const existing = providers.find((provider) => provider.issuer === issuerUrl && provider.audience === OPENAI_FEDERATION_AUDIENCE);
	if (existing !== undefined) return String(existing.id);
	const created = (await client.post("/organization/workload_identity_providers", {
		name: PROVIDER_NAME,
		type: "oidc",
		issuer: issuerUrl,
		audience: OPENAI_FEDERATION_AUDIENCE,
		enabled: true,
	})) as { id: string };
	actions.push(`created identity provider ${created.id}`);
	return created.id;
}

async function ensureServiceAccount(client: OpenAiAdminClient, projectId: string, name: string, actions: string[]): Promise<string> {
	const accounts = await listAll(client, `/organization/projects/${projectId}/service_accounts`);
	const existing = accounts.find((account) => account.name === name);
	if (existing !== undefined) return String(existing.id);
	const created = (await client.post(`/organization/projects/${projectId}/service_accounts`, { name })) as {
		id: string;
		api_key?: { id?: string };
	};
	actions.push(`created service account ${created.id}`);
	if (created.api_key?.id !== undefined) {
		await client.delete(`/organization/projects/${projectId}/api_keys/${created.api_key.id}`);
		actions.push("deleted the API key that came with the new service account");
	}
	return created.id;
}

async function ensureFederationRules(
	client: OpenAiAdminClient,
	identityProviderId: string,
	projectId: string,
	serviceAccountId: string,
	environmentName: string,
	roleArns: readonly string[],
	actions: string[],
): Promise<void> {
	const rulesPath = `/organization/workload_identity_providers/${identityProviderId}/federation_rules`;
	const rules = await listAll(client, rulesPath);
	for (const roleArn of roleArns) {
		const name = `chatticus-${environmentName}-${roleNameOf(roleArn)}`.slice(0, 128);
		const wanted = { attribute_matchers: { sub: roleArn }, project_id: projectId, service_account_id: serviceAccountId };
		const existing = rules.find((rule) => rule.name === name);
		if (existing === undefined) {
			await client.post(rulesPath, { name, enabled: true, ...wanted });
			actions.push(`created rule ${name}`);
			continue;
		}
		const matchers = existing.attribute_matchers as { sub?: string } | undefined;
		if (matchers?.sub !== roleArn || existing.service_account_id !== serviceAccountId) {
			await client.post(`${rulesPath}/${String(existing.id)}`, { attribute_matchers: wanted.attribute_matchers, enabled: true });
			actions.push(`updated rule ${name}`);
		}
	}
}

/**
 * Make OpenAI trust the AWS account and map each environment's function roles to that environment's own project service
 * account, creating only what is missing. Running it again changes nothing. The admin key is used for these calls alone and
 * appears in no result, error or log line.
 */
export async function provisionOpenAiFederation(
	client: OpenAiAdminClient,
	projectId: string,
	environments: readonly EnvironmentFederationInput[],
): Promise<readonly EnvironmentFederationResult[]> {
	const results: EnvironmentFederationResult[] = [];
	const providerIdsByIssuer = new Map<string, string>();
	for (const environment of environments) {
		const actions: string[] = [];
		let identityProviderId = providerIdsByIssuer.get(environment.issuerUrl);
		if (identityProviderId === undefined) {
			identityProviderId = await ensureIdentityProvider(client, environment.issuerUrl, actions);
			providerIdsByIssuer.set(environment.issuerUrl, identityProviderId);
		}
		const serviceAccountId = await ensureServiceAccount(client, projectId, `chatticus-${environment.environmentName}`, actions);
		await ensureFederationRules(client, identityProviderId, projectId, serviceAccountId, environment.environmentName, environment.roleArns, actions);
		results.push({ environmentName: environment.environmentName, identityProviderId, serviceAccountId, actions });
	}
	return results;
}
