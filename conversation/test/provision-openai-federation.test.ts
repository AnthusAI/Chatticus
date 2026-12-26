import { describe, expect, it } from "vitest";
import { createDryRunClient, provisionOpenAiFederation, type OpenAiAdminClient } from "../src/federation/provision-openai-federation.ts";

function fakeOpenAi() {
	const providers: Record<string, unknown>[] = [];
	const serviceAccounts: Record<string, unknown>[] = [];
	const apiKeys: Record<string, unknown>[] = [];
	const rules: Record<string, unknown>[] = [];
	const deletedApiKeys: string[] = [];
	let counter = 0;
	const nextId = (prefix: string) => `${prefix}_${++counter}`;
	const client: OpenAiAdminClient = {
		async get(path) {
			if (path.startsWith("/organization/workload_identity_providers?")) return { data: providers };
			if (path.includes("/federation_rules?")) return { data: rules };
			if (path.includes("/service_accounts?")) return { data: serviceAccounts };
			if (path.includes("/api_keys?")) return { data: apiKeys };
			throw new Error(`unexpected GET ${path}`);
		},
		async post(path, body) {
			const payload = body as Record<string, unknown>;
			if (path === "/organization/workload_identity_providers") {
				const provider = { id: nextId("idp"), ...payload };
				providers.push(provider);
				return provider;
			}
			if (path.endsWith("/service_accounts")) {
				const account = { id: nextId("svc"), name: payload.name };
				serviceAccounts.push(account);
				apiKeys.push({ id: nextId("key"), owner: { service_account: { id: account.id } } });
				return account;
			}
			if (path.endsWith("/federation_rules")) {
				const rule = { id: nextId("rule"), ...payload };
				rules.push(rule);
				return rule;
			}
			const existing = rules.find((rule) => path.endsWith(`/${String(rule.id)}`));
			if (existing === undefined) throw new Error(`unexpected POST ${path}`);
			Object.assign(existing, payload);
			return existing;
		},
		async delete(path) {
			if (path.includes("/federation_rules/")) {
				rules.splice(rules.findIndex((rule) => path.endsWith(`/${String(rule.id)}`)), 1);
				return {};
			}
			deletedApiKeys.push(path);
			apiKeys.splice(apiKeys.findIndex((key) => path.endsWith(`/${String(key.id)}`)), 1);
			return {};
		},
	};
	return { client, providers, serviceAccounts, rules, apiKeys, deletedApiKeys };
}

const ENVIRONMENTS = [
	{ environmentName: "development", issuerUrl: "https://issuer.example", roleArns: ["arn:aws:iam::1:role/dev-front", "arn:aws:iam::1:role/dev-turn"] },
	{ environmentName: "production", issuerUrl: "https://issuer.example", roleArns: ["arn:aws:iam::1:role/prod-front"] },
];

describe("provisionOpenAiFederation", () => {
	it("creates one provider, one service account per environment and one rule per role, and drops the key that comes with an account", async () => {
		const fake = fakeOpenAi();
		const results = await provisionOpenAiFederation(fake.client, "proj_1", ENVIRONMENTS);
		expect(fake.providers).toHaveLength(1);
		expect(fake.serviceAccounts.map((account) => account.name)).toEqual(["chatticus-development", "chatticus-production"]);
		expect(fake.rules.map((rule) => (rule.attribute_matchers as { sub: string }).sub)).toEqual([
			"arn:aws:iam::1:role/dev-front",
			"arn:aws:iam::1:role/dev-turn",
			"arn:aws:iam::1:role/prod-front",
		]);
		expect(fake.deletedApiKeys).toHaveLength(2);
		expect(results.map((result) => result.serviceAccountId)).toEqual(fake.serviceAccounts.map((account) => account.id));
	});

	it("changes nothing when run again", async () => {
		const fake = fakeOpenAi();
		await provisionOpenAiFederation(fake.client, "proj_1", ENVIRONMENTS);
		const again = await provisionOpenAiFederation(fake.client, "proj_1", ENVIRONMENTS);
		expect(fake.providers).toHaveLength(1);
		expect(fake.serviceAccounts).toHaveLength(2);
		expect(fake.rules).toHaveLength(3);
		expect(again.flatMap((result) => result.actions)).toEqual([]);
	});

	it("never deletes the key of a service account that already existed unless told to", async () => {
		const fake = fakeOpenAi();
		fake.serviceAccounts.push({ id: "svc_dashboard", name: "chatticus-development" });
		fake.apiKeys.push({ id: "key_live", owner: { service_account: { id: "svc_dashboard" } } });
		await expect(provisionOpenAiFederation(fake.client, "proj_1", ENVIRONMENTS)).rejects.toThrow("key_live");
		expect(fake.apiKeys).toHaveLength(1);
		expect(fake.deletedApiKeys).toEqual([]);
	});

	it("deletes the key of an existing service account when explicitly asked", async () => {
		const fake = fakeOpenAi();
		fake.serviceAccounts.push({ id: "svc_dashboard", name: "chatticus-development" });
		fake.apiKeys.push({ id: "key_live", owner: { service_account: { id: "svc_dashboard" } } });
		await provisionOpenAiFederation(fake.client, "proj_1", ENVIRONMENTS, { deleteKeysOfExistingServiceAccounts: true });
		expect(fake.apiKeys).toEqual([]);
	});

	it("says what it would delete in a dry run and deletes nothing", async () => {
		const fake = fakeOpenAi();
		fake.serviceAccounts.push({ id: "svc_dashboard", name: "chatticus-development" });
		fake.apiKeys.push({ id: "key_live", owner: { service_account: { id: "svc_dashboard" } } });
		const results = await provisionOpenAiFederation(createDryRunClient(fake.client), "proj_1", ENVIRONMENTS, {
			dryRun: true,
			deleteKeysOfExistingServiceAccounts: true,
		});
		expect(results[0]!.actions).toContain("would delete an API key of service account svc_dashboard");
		expect(fake.apiKeys).toHaveLength(1);
	});

	it("replaces a rule that maps to the wrong service account", async () => {
		const fake = fakeOpenAi();
		await provisionOpenAiFederation(fake.client, "proj_1", ENVIRONMENTS);
		fake.rules[0]!.service_account_id = "svc_wrong";
		await provisionOpenAiFederation(fake.client, "proj_1", ENVIRONMENTS);
		expect(fake.rules).toHaveLength(3);
		expect(fake.rules.some((rule) => rule.service_account_id === "svc_wrong")).toBe(false);
	});

	it("lists everything it would create in a dry run and creates nothing", async () => {
		const fake = fakeOpenAi();
		const results = await provisionOpenAiFederation(createDryRunClient(fake.client), "proj_1", ENVIRONMENTS);
		expect(fake.providers).toEqual([]);
		expect(fake.rules).toEqual([]);
		expect(results.flatMap((result) => result.actions).filter((action) => action.startsWith("created rule"))).toHaveLength(3);
	});

	it("repairs a rule that points at the wrong role", async () => {
		const fake = fakeOpenAi();
		await provisionOpenAiFederation(fake.client, "proj_1", ENVIRONMENTS);
		(fake.rules[0]!.attribute_matchers as { sub: string }).sub = "arn:aws:iam::1:role/other";
		await provisionOpenAiFederation(fake.client, "proj_1", ENVIRONMENTS);
		const repaired = fake.rules.find((rule) => rule.name === "chatticus-development-dev-front");
		expect((repaired!.attribute_matchers as { sub: string }).sub).toBe("arn:aws:iam::1:role/dev-front");
	});
});
