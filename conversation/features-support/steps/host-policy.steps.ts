import assert from "node:assert/strict";
import { Then, When } from "@cucumber/cucumber";
import { DynamoPolicyDenialStore } from "../../src/policy/dogwood/policy-denial-store.ts";
import { RemoteOperatorPolicyLayer, HOST_POLICY_UNREACHABLE_REASON } from "../../src/policy/dogwood/remote-operator-policy.ts";
import type { OperatorPolicyVerdict } from "../../src/policy/dogwood/operator-policy-decider.ts";
import { httpBaseUrl } from "../front-door.ts";
import { gatewayScenarioOf } from "../model-gateway-support.ts";
import type { ChatticusWorld } from "../world.ts";
import { turnOf } from "./model-gateway.steps.ts";

type HostAnswer = { readonly status: number; readonly body: { allowed?: boolean; reason?: string; rule_identifiers?: string[] } };

const answers = new WeakMap<ChatticusWorld, HostAnswer[]>();
const remoteVerdicts = new WeakMap<ChatticusWorld, OperatorPolicyVerdict>();

async function askHost(world: ChatticusWorld, token: string | null, toolName: string, toolArguments: Record<string, string>): Promise<void> {
	const headers: Record<string, string> = { "content-type": "application/json" };
	if (token !== null) headers.authorization = `Bearer ${token}`;
	const response = await fetch(`${await httpBaseUrl(world)}/orgs/${turnOf(world).tenantId}/model-gateway/v1/policy/decide`, {
		method: "POST",
		headers,
		body: JSON.stringify({ tool_name: toolName, arguments: toolArguments }),
	});
	const body = (await response.json().catch(() => ({}))) as HostAnswer["body"];
	const scenario = gatewayScenarioOf(world);
	scenario.lastResponse = response;
	scenario.lastBody = JSON.stringify(body);
	answers.set(world, [...(answers.get(world) ?? []), { status: response.status, body }]);
}

const lastAnswer = (world: ChatticusWorld): HostAnswer => {
	const answer = answers.get(world)?.at(-1);
	assert.ok(answer, "The host was not asked.");
	return answer;
};

When(
	"the container asks the host to decide the tool {string} with the argument {string} set to {string}",
	async function (this: ChatticusWorld, toolName: string, name: string, value: string) {
		await askHost(this, gatewayScenarioOf(this).lastToken, toolName, { [name]: value });
	},
);

When(
	"the container asks the host to decide the tool {string} {int} times with the argument {string} set to {string}",
	async function (this: ChatticusWorld, toolName: string, times: number, name: string, value: string) {
		for (let attempt = 0; attempt < times; attempt += 1) await askHost(this, gatewayScenarioOf(this).lastToken, toolName, { [name]: value });
	},
);

When("the container asks the host to decide a call without a token", async function (this: ChatticusWorld) {
	await askHost(this, null, "read_workspace", { path: "/workspace/notes.txt" });
});

When("a container asks a host that cannot be reached to decide the tool {string}", async function (this: ChatticusWorld, toolName: string) {
	const layer = new RemoteOperatorPolicyLayer({
		gatewayBaseUrl: "http://127.0.0.1:1/orgs/anthus/model-gateway/v1",
		tokenProvider: async () => "token",
		timeoutMilliseconds: 2000,
	});
	remoteVerdicts.set(this, await layer.decide(toolName, { path: "/workspace/notes.txt" }));
});

Then("the host allows the call", function (this: ChatticusWorld) {
	const answer = lastAnswer(this);
	assert.equal(answer.status, 200);
	assert.equal(answer.body.allowed, true);
});

Then("the host answers with status {int}", function (this: ChatticusWorld, status: number) {
	assert.equal(lastAnswer(this).status, status);
});

Then("the last answer denies the call by the rule {string}", function (this: ChatticusWorld, ruleIdentifier: string) {
	const answer = lastAnswer(this);
	assert.equal(answer.status, 200);
	assert.equal(answer.body.allowed, false);
	assert.deepEqual(answer.body.rule_identifiers, [ruleIdentifier]);
});

Then("the call is denied because the host's policy could not be reached", function (this: ChatticusWorld) {
	const verdict = remoteVerdicts.get(this);
	assert.ok(verdict && !verdict.allowed);
	assert.equal(verdict.reason, HOST_POLICY_UNREACHABLE_REASON);
});

Then("the organization's denial log holds one refusal of {string} by the rule {string}", async function (this: ChatticusWorld, toolName: string, ruleIdentifier: string) {
	const store = new DynamoPolicyDenialStore(this.messagingTable.client, this.messagingTable.tableName);
	const denials = await store.list(turnOf(this).tenantId, { limit: 10 });
	assert.equal(denials.length, 1);
	assert.equal(denials[0]?.toolName, toolName);
	assert.deepEqual(denials[0]?.ruleIdentifiers, [ruleIdentifier]);
	assert.ok(!JSON.stringify(denials).includes("alex@example.com"));
});
