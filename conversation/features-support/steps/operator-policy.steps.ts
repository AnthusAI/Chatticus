import assert from "node:assert/strict";
import { Given, Then, When } from "@cucumber/cucumber";
import { OperatorPolicyDecider, type OperatorPolicyVerdict } from "../../src/policy/dogwood/operator-policy-decider.ts";
import type { PolicyDenialRecorder } from "../../src/policy/dogwood/policy-denial-store.ts";
import { InMemoryPolicyHistoryStore } from "../../src/policy/dogwood/policy-history-store.ts";
import { FakeClock } from "../clock.ts";
import type { ChatticusWorld } from "../world.ts";

type OperatorPolicyScenario = {
	readonly store: InMemoryPolicyHistoryStore;
	readonly clock: FakeClock;
	decider: OperatorPolicyDecider;
	eventCounter: number;
	role: string;
	denials?: PolicyDenialRecorder;
	readonly verdicts: OperatorPolicyVerdict[];
};

const scenarios = new WeakMap<ChatticusWorld, OperatorPolicyScenario>();

const newDecider = (store: InMemoryPolicyHistoryStore, clock: FakeClock, scenario: () => OperatorPolicyScenario, policySource?: string): OperatorPolicyDecider =>
	new OperatorPolicyDecider({
		store,
		scope: { tenantId: "anthus", botId: "ada", channelId: "general" },
		turnId: "turn-1",
		now: () => clock.now(),
		newEventIdentifier: () => `event-${(scenario().eventCounter += 1)}`,
		...(scenario().denials === undefined ? {} : { denials: scenario().denials as PolicyDenialRecorder, newDenialIdentifier: () => `denial-${(scenario().eventCounter += 1)}` }),
		...(policySource === undefined ? {} : { policySource }),
		resolveFacts: async () => ({ actingUser: "ryan", organization: "anthus", role: scenario().role, bot: "ada", channel: "general", turn: "turn-1" }),
	});

const scenarioOf = (world: ChatticusWorld): OperatorPolicyScenario => {
	const scenario = scenarios.get(world);
	assert.ok(scenario, "The scenario has no operator policy conversation.");
	return scenario;
};

const sendMessages = async (world: ChatticusWorld, count: number): Promise<void> => {
	const scenario = scenarioOf(world);
	for (let sent = 0; sent < count; sent += 1) {
		scenario.clock.advanceSeconds(1);
		scenario.verdicts.push(await scenario.decider.decide("send", { recipient: "alex@example.com", body: "hello" }));
	}
};

Given("a conversation with an operator policy", function (this: ChatticusWorld) {
	const store = new InMemoryPolicyHistoryStore();
	const clock = new FakeClock();
	const scenario: OperatorPolicyScenario = { store, clock, eventCounter: 0, role: "owner", verdicts: [], decider: null as never };
	scenario.decider = newDecider(store, clock, () => scenario);
	scenarios.set(this, scenario);
});

Given("the acting person is {string}", function (this: ChatticusWorld, role: string) {
	scenarioOf(this).role = role;
});

When("the bot purchases {string}", async function (this: ChatticusWorld, item: string) {
	const scenario = scenarioOf(this);
	scenario.clock.advanceSeconds(1);
	scenario.verdicts.push(await scenario.decider.decide("purchase", { item }));
});

Then("the last purchase is denied by the rule {string}", function (this: ChatticusWorld, ruleIdentifier: string) {
	const verdict = scenarioOf(this).verdicts.at(-1);
	assert.ok(verdict && !verdict.allowed, "The last purchase was not denied.");
	assert.deepEqual(verdict.ruleIdentifiers, [ruleIdentifier]);
});

Given("the policy history cannot be written", function (this: ChatticusWorld) {
	scenarioOf(this).store.failAppends = true;
});

Given("the bot has sent {int} messages within the hour", async function (this: ChatticusWorld, count: number) {
	await sendMessages(this, count);
});

When("the bot sends {int} messages within the hour", async function (this: ChatticusWorld, count: number) {
	await sendMessages(this, count);
});

When("the bot sends {int} more message", async function (this: ChatticusWorld, count: number) {
	await sendMessages(this, count);
});

When("another owner takes the conversation over", async function (this: ChatticusWorld) {
	const scenario = scenarioOf(this);
	await scenario.decider.dispose();
	scenario.decider = newDecider(scenario.store, scenario.clock, () => scenario);
});

When("{int} hours pass", function (this: ChatticusWorld, hours: number) {
	scenarioOf(this).clock.advanceSeconds(hours * 3600);
});

When("the bot calls the tool {string}", async function (this: ChatticusWorld, toolName: string) {
	const scenario = scenarioOf(this);
	scenario.clock.advanceSeconds(1);
	scenario.verdicts.push(await scenario.decider.decide(toolName, {}));
});

When("the bot calls the tool {string} for the file {string}", async function (this: ChatticusWorld, toolName: string, path: string) {
	const scenario = scenarioOf(this);
	scenario.clock.advanceSeconds(1);
	scenario.verdicts.push(await scenario.decider.decide(toolName, { path }));
});

Then("every send is allowed", function (this: ChatticusWorld) {
	for (const verdict of scenarioOf(this).verdicts) assert.equal(verdict.allowed, true);
});

Then("the {int}th send is denied by the rule {string}", function (this: ChatticusWorld, position: number, ruleIdentifier: string) {
	const verdict = scenarioOf(this).verdicts[position - 1];
	assert.ok(verdict && !verdict.allowed, `Send ${position} was not denied.`);
	assert.deepEqual(verdict.ruleIdentifiers, [ruleIdentifier]);
});

Then("the last send is denied by the rule {string}", function (this: ChatticusWorld, ruleIdentifier: string) {
	const verdict = scenarioOf(this).verdicts.at(-1);
	assert.ok(verdict && !verdict.allowed, "The last send was not denied.");
	assert.deepEqual(verdict.ruleIdentifiers, [ruleIdentifier]);
});

Then("the last send is allowed", function (this: ChatticusWorld) {
	assert.equal(scenarioOf(this).verdicts.at(-1)?.allowed, true);
});

Then("the denial reads {string}", function (this: ChatticusWorld, text: string) {
	const verdict = scenarioOf(this).verdicts.find((candidate) => !candidate.allowed);
	assert.ok(verdict && !verdict.allowed);
	assert.ok(verdict.reason.startsWith(text), verdict.reason);
});

Then("the call is denied", function (this: ChatticusWorld) {
	assert.equal(scenarioOf(this).verdicts.at(-1)?.allowed, false);
});

Then("the call is allowed", function (this: ChatticusWorld) {
	assert.equal(scenarioOf(this).verdicts.at(-1)?.allowed, true);
});

When("the bot runs the terminal command {string}", async function (this: ChatticusWorld, command: string) {
	const scenario = scenarioOf(this);
	scenario.clock.advanceSeconds(1);
	scenario.verdicts.push(await scenario.decider.decide("run_terminal", { command, cwd: "/workspace" }));
});

Then("the last terminal command is denied by the rule {string}", function (this: ChatticusWorld, ruleIdentifier: string) {
	const verdict = scenarioOf(this).verdicts.at(-1);
	assert.ok(verdict && !verdict.allowed, "The last terminal command was not denied.");
	assert.deepEqual(verdict.ruleIdentifiers, [ruleIdentifier]);
});

Then("the policy history holds the program {string} and no part of the command", async function (this: ChatticusWorld, program: string) {
	const events = await scenarioOf(this).store.readSince({ tenantId: "anthus", botId: "ada", channelId: "general" }, 0);
	assert.equal(events.length, 1);
	assert.deepEqual(events[0]?.input, { program });
	assert.ok(!JSON.stringify(events).includes("secret"));
});

export function recordDenialsOfOperatorPolicy(world: ChatticusWorld, denials: PolicyDenialRecorder): void {
	const scenario = scenarioOf(world);
	scenario.denials = denials;
	scenario.decider = newDecider(scenario.store, scenario.clock, () => scenario);
}

const POLICY_WHOSE_FORBID_RULE_FAILS = `
@id("allow_unless_forbidden")
permit(principal, action, resource);

@id("forbid_that_fails")
forbid(principal, action == Tactus::Action::"tool.read_workspace", resource)
when { context.input.missing_attribute == "x" };
`;

Given("a conversation whose forbid rule fails while it is evaluated", function (this: ChatticusWorld) {
	const store = new InMemoryPolicyHistoryStore();
	const clock = new FakeClock();
	const scenario: OperatorPolicyScenario = { store, clock, eventCounter: 0, role: "owner", verdicts: [], decider: null as never };
	scenario.decider = newDecider(store, clock, () => scenario, POLICY_WHOSE_FORBID_RULE_FAILS);
	scenarios.set(this, scenario);
});

When("the bot runs {int} terminal commands within the hour", async function (this: ChatticusWorld, count: number) {
	const scenario = scenarioOf(this);
	for (let run = 0; run < count; run += 1) {
		scenario.clock.advanceSeconds(1);
		scenario.verdicts.push(await scenario.decider.decide("run_terminal", { command: "ls", cwd: "/workspace" }));
	}
});

Then("the {int}st terminal command is denied by the rule {string}", function (this: ChatticusWorld, position: number, ruleIdentifier: string) {
	const verdict = scenarioOf(this).verdicts[position - 1];
	assert.ok(verdict && !verdict.allowed, `Terminal command ${position} was not denied.`);
	assert.deepEqual(verdict.ruleIdentifiers, [ruleIdentifier]);
});

When("the bot uses the {string} tool with the action {string}", async function (this: ChatticusWorld, toolName: string, action: string) {
	const scenario = scenarioOf(this);
	scenario.clock.advanceSeconds(1);
	scenario.verdicts.push(await scenario.decider.decide(toolName, { action }));
});

When("the bot uses the {string} tool {int} times within the hour", async function (this: ChatticusWorld, toolName: string, count: number) {
	const scenario = scenarioOf(this);
	for (let call = 0; call < count; call += 1) {
		scenario.clock.advanceSeconds(1);
		scenario.verdicts.push(await scenario.decider.decide(toolName, { action: "get" }));
	}
});

Then("the {int}st data tool call is denied by the rule {string}", function (this: ChatticusWorld, position: number, ruleIdentifier: string) {
	const verdict = scenarioOf(this).verdicts[position - 1];
	assert.ok(verdict && !verdict.allowed, `Call ${position} was not denied.`);
	assert.deepEqual(verdict.ruleIdentifiers, [ruleIdentifier]);
});
