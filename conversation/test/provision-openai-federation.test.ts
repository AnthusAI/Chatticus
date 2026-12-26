import { describe, expect, it } from "vitest";
import { provisionOpenAiFederation, type OpenAiAdminClient } from "../src/federation/provision-openai-federation.ts";

function fakeOpenAi() {
	const providers: Record<string, unknown>[] = [];
	const serviceAccounts: Record<string, unknown>[] = [];
	const rules: Record<string, unknown>[] = [];
	const deletedApiKeys: string[] = [];
	let counter = 0;
	const nextId = (prefix: string) => `${prefix}_${++counter}`;
	const client: OpenAiAdminClient = {
		async get(path) {
			if (path.startsWith("/organization/workload_identity_providers?")) return { data: providers };
			if (path.includes("/federation_rules?")) return { data: rules };
			if (path.includes("/service_accounts?")) return { data: serviceAccounts };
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
				return { ...account, api_key: { id: nextId("key"), value: "sk-never-kept" } };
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
			deletedApiKeys.push(path);
			return {};
		},
	};
	return { client, providers, serviceAccounts, rules, deletedApiKeys };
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
		expect(JSON.stringify(results)).not.toContain("sk-never-kept");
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

	it("repairs a rule that points at the wrong role", async () => {
		const fake = fakeOpenAi();
		await provisionOpenAiFederation(fake.client, "proj_1", ENVIRONMENTS);
		(fake.rules[0]!.attribute_matchers as { sub: string }).sub = "arn:aws:iam::1:role/other";
		await provisionOpenAiFederation(fake.client, "proj_1", ENVIRONMENTS);
		expect((fake.rules[0]!.attribute_matchers as { sub: string }).sub).toBe("arn:aws:iam::1:role/dev-front");
	});
});
