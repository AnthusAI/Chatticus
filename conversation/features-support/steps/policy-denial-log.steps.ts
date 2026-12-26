import assert from "node:assert/strict";
import { Given, Then, When } from "@cucumber/cucumber";
import { recordDenialsOfOperatorPolicy } from "./operator-policy.steps.ts";
import { DynamoPolicyDenialStore, InMemoryPolicyDenialStore } from "../../src/policy/dogwood/policy-denial-store.ts";
import { OrganizationsKernelImpl } from "../../src/domain/organizations.ts";
import { recordResponse, type RecordedResponse } from "../api.ts";
import { bearerFor } from "../front-door.ts";
import { MEMBER_EMAIL, OWNER_EMAIL, provisionEnabledOrganizationWithCeiling, spendScenario } from "../spend-ceiling.ts";
import type { ChatticusWorld } from "../world.ts";

const kernel = new OrganizationsKernelImpl();
const STRANGER_EMAIL = "stranger@example.com";

type DenialLogScenario = { readonly denials: InMemoryPolicyDenialStore; response: RecordedResponse | null };
const logs = new WeakMap<ChatticusWorld, DenialLogScenario>();

const logOf = (world: ChatticusWorld): DenialLogScenario => {
	const log = logs.get(world);
	assert.ok(log, "The scenario is not recording denials.");
	return log;
};

Given("denials are being recorded", function (this: ChatticusWorld) {
	const denials = new InMemoryPolicyDenialStore();
	logs.set(this, { denials, response: null });
	recordDenialsOfOperatorPolicy(this, denials);
});

Given("the denial store cannot be written", function (this: ChatticusWorld) {
	logOf(this).denials.failRecords = true;
});

Then("one denial is recorded for the tool {string} by the rule {string}", async function (this: ChatticusWorld, toolName: string, ruleIdentifier: string) {
	const denials = await logOf(this).denials.list("anthus", { limit: 10 });
	assert.equal(denials.length, 1);
	assert.equal(denials[0]?.toolName, toolName);
	assert.deepEqual(denials[0]?.ruleIdentifiers, ruleIdentifier === "" ? [] : [ruleIdentifier]);
});

Then("the recorded denial holds no part of the command", async function (this: ChatticusWorld) {
	assert.ok(!JSON.stringify(await logOf(this).denials.list("anthus", { limit: 10 })).includes("secret"));
});

Then("{int} denials are recorded", async function (this: ChatticusWorld, count: number) {
	assert.equal((await logOf(this).denials.list("anthus", { limit: 100 })).length, count);
});

Then("no denial is recorded", async function (this: ChatticusWorld) {
	assert.equal((await logOf(this).denials.list("anthus", { limit: 10 })).length, 0);
});

Given("an organization with an owner and a member where the policy refused one call for each", async function (this: ChatticusWorld) {
	await provisionEnabledOrganizationWithCeiling(this);
	const state = spendScenario(this);
	const dependencies = { store: this.messagingStore(), clock: this.clock, ids: this.ids };
	const member = await kernel.signIn(MEMBER_EMAIL, dependencies);
	const invitation = await kernel.inviteByEmail(state.tenantId, state.ownerUserId, MEMBER_EMAIL, dependencies);
	await kernel.acceptInvitation(invitation.invitationId, member, dependencies);
	state.memberUserId = member.userId;
	await kernel.signIn(STRANGER_EMAIL, dependencies);
	const store = new DynamoPolicyDenialStore(this.messagingTable.client, this.messagingTable.tableName);
	for (const [index, actingUser] of [state.ownerUserId, member.userId].entries()) {
		await store.record(state.tenantId, {
			denialId: `denial-${index}`,
			botId: "ada",
			channelId: "general",
			turnId: `turn-${index}`,
			actingUser,
			layer: "operator",
			toolName: "run_terminal",
			ruleIdentifiers: ["outsiders_cannot_run_terminal"],
			reason: 'Blocked by organization policy rule "outsiders_cannot_run_terminal".',
			occurredAtMilliseconds: 1_800_000_000_000 + index,
		});
	}
	logs.set(this, { denials: new InMemoryPolicyDenialStore(), response: null });
});

const readDenialsAs = async (world: ChatticusWorld, email: string): Promise<void> => {
	assert.ok(world.api, "The scenario has no HTTP front door.");
	logOf(world).response = await recordResponse(
		await world.api.get(`/orgs/${spendScenario(world).tenantId}/policy/denials`, { headers: await bearerFor(world, email) }),
	);
};

When("the owner reads the policy denials", async function (this: ChatticusWorld) {
	await readDenialsAs(this, OWNER_EMAIL);
});

When("the member reads the policy denials", async function (this: ChatticusWorld) {
	await readDenialsAs(this, MEMBER_EMAIL);
});

When("a stranger reads the policy denials", async function (this: ChatticusWorld) {
	await readDenialsAs(this, STRANGER_EMAIL);
});

Then("the answer holds {int} denial(s)", function (this: ChatticusWorld, count: number) {
	const response = logOf(this).response;
	assert.ok(response);
	assert.equal(response.status, 200, response.text);
	assert.equal(response.json.denials.length, count);
});

Then("every denial in the answer was refused on the member's behalf", function (this: ChatticusWorld) {
	const state = spendScenario(this);
	for (const denial of logOf(this).response?.json.denials ?? []) assert.equal(denial.acting_user, state.memberUserId);
});

Then("the answer is refused", function (this: ChatticusWorld) {
	const status = logOf(this).response?.status ?? 0;
	assert.ok(status === 401 || status === 403, `Expected a refusal, got ${status}.`);
});
