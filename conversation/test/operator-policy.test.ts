import { describe, expect, it } from "vitest";
import { HOST_POLICY_UNREACHABLE_REASON } from "../src/policy/dogwood/remote-operator-policy.ts";
import { OperatorPolicyDecider, POLICY_UNAVAILABLE_REASON, POLICY_UNKNOWN_TOOL_REASON } from "../src/policy/dogwood/operator-policy-decider.ts";
import { PLATFORM_OPERATOR_POLICY_SOURCE, ruleIdentifiersOf } from "../src/policy/dogwood/operator-policy.ts";
import { InMemoryPolicyHistoryStore } from "../src/policy/dogwood/policy-history-store.ts";
import { DOGWOOD_TOOL_INPUT_FIELDS, buildToolActionSchema, programNameOfCommand } from "../src/policy/dogwood/tool-action-schema.ts";
import { BOT_HANDOFF_ROLE, operatorFactsResolver } from "../src/policy/dogwood/operator-facts.ts";
import { loadDogwoodModule } from "../src/policy/dogwood/dogwood-module.ts";

const scope = { tenantId: "anthus", botId: "ada", channelId: "general" };

const deciderOver = (store: InMemoryPolicyHistoryStore, startMilliseconds: number, policySource?: string) => {
	let milliseconds = startMilliseconds;
	let counter = 0;
	return new OperatorPolicyDecider({
		store,
		scope,
		turnId: "turn-1",
		now: () => new Date((milliseconds += 1000)),
		newEventIdentifier: () => `event-${(counter += 1)}`,
		resolveFacts: async () => ({ actingUser: "ryan", organization: "anthus", role: "owner", bot: "ada", channel: "general", turn: "turn-1" }),
		...(policySource === undefined ? {} : { policySource }),
	});
};

describe("the platform operator policy", () => {
	it("gives every rule an identifier", () => {
		expect(ruleIdentifiersOf(PLATFORM_OPERATOR_POLICY_SOURCE).length).toBe(PLATFORM_OPERATOR_POLICY_SOURCE.split("@id(").length - 1);
	});

	it("validates against the action schema of the tools", () => {
		const report = loadDogwoodModule().validate(PLATFORM_OPERATOR_POLICY_SOURCE, buildToolActionSchema());
		expect(report.errors).toEqual([]);
		expect(report.passed).toBe(true);
	});

	it("declares an action for every tool that has input fields", () => {
		const schema = buildToolActionSchema();
		for (const toolName of Object.keys(DOGWOOD_TOOL_INPUT_FIELDS)) expect(schema).toContain(`"tool.${toolName}"`);
	});
});

describe("the reasons the chat recognises", () => {
	it("start with the text the chat looks for", () => {
		expect(POLICY_UNAVAILABLE_REASON.startsWith("Blocked by organization policy:")).toBe(true);
		expect(POLICY_UNKNOWN_TOOL_REASON.startsWith("Blocked by organization policy:")).toBe(true);
		expect(HOST_POLICY_UNREACHABLE_REASON.startsWith("Blocked by organization policy:")).toBe(true);
	});
});

describe("the operator policy decider", () => {
	it("allows calls under the caps and denies the eleventh send in an hour with the rule id", async () => {
		const decider = deciderOver(new InMemoryPolicyHistoryStore(), 1_800_000_000_000);
		const verdicts = [];
		for (let attempt = 0; attempt < 12; attempt += 1) verdicts.push(await decider.decide("send", { recipient: "a@example.com", body: "hi" }));
		expect(verdicts.filter((verdict) => verdict.allowed).length).toBe(10);
		const denial = verdicts[10];
		expect(denial).toMatchObject({
			allowed: false,
			ruleIdentifiers: ["cap_sends_per_hour"],
			reason: 'Blocked by organization policy rule "cap_sends_per_hour".',
		});
		await decider.dispose();
	});

	it("keeps the history across a rebuilt decider, as a takeover by another owner does", async () => {
		const store = new InMemoryPolicyHistoryStore();
		const first = deciderOver(store, 1_800_000_000_000);
		for (let attempt = 0; attempt < 10; attempt += 1) await first.decide("send", { recipient: "a@example.com" });
		await first.dispose();
		const second = deciderOver(store, 1_800_000_100_000);
		expect(await second.decide("send", { recipient: "a@example.com" })).toMatchObject({ allowed: false });
		await second.dispose();
	});

	it("forgets calls older than the window", async () => {
		const store = new InMemoryPolicyHistoryStore();
		const first = deciderOver(store, 1_800_000_000_000);
		for (let attempt = 0; attempt < 10; attempt += 1) await first.decide("send", { recipient: "a@example.com" });
		await first.dispose();
		const later = deciderOver(store, 1_800_000_000_000 + 2 * 3600 * 1000);
		expect(await later.decide("send", { recipient: "a@example.com" })).toEqual({ allowed: true });
		await later.dispose();
	});

	it("denies a tool the schema does not cover", async () => {
		const decider = deciderOver(new InMemoryPolicyHistoryStore(), 1_800_000_000_000);
		expect(await decider.decide("mystery_tool", {})).toMatchObject({ allowed: false });
	});

	it("denies when the policy source cannot be loaded", async () => {
		const decider = deciderOver(new InMemoryPolicyHistoryStore(), 1_800_000_000_000, "permit(");
		expect(await decider.decide("read_workspace", { path: "/workspace/a" })).toMatchObject({ allowed: false });
	});

	it("denies when the call cannot be recorded", async () => {
		const store = new InMemoryPolicyHistoryStore();
		store.failAppends = true;
		const decider = deciderOver(store, 1_800_000_000_000);
		expect(await decider.decide("read_workspace", { path: "/workspace/a" })).toMatchObject({ allowed: false });
	});
});

describe("the program of a terminal command", () => {
	it("is the plain name of the first word and never an assignment or a path's directories", () => {
		expect(programNameOfCommand("  /usr/bin/git status")).toBe("git");
		expect(programNameOfCommand("TOKEN=abc123 curl x")).toBe("other");
		expect(programNameOfCommand("sk-live-abcdef0123456789 --flag")).toBe("other");
		expect(programNameOfCommand("")).toBe("other");
		expect(programNameOfCommand("$(whoami)")).toBe("other");
	});
});

describe("replaying history written by a newer version", () => {
	it("skips events of actions this version does not declare instead of failing", async () => {
		const store = new InMemoryPolicyHistoryStore();
		await store.append(scope, { eventId: "e1", actionName: "tool.from_the_future", input: { action: "x" }, occurredAtMilliseconds: 1_800_000_000_000 });
		await store.append(scope, { eventId: "e2", actionName: "send", input: { recipient: "a@example.com" }, occurredAtMilliseconds: 1_800_000_001_000 });
		const decider = deciderOver(store, 1_800_000_002_000);
		expect(await decider.decide("send", { recipient: "a@example.com" })).toEqual({ allowed: true });
		await decider.dispose();
	});
});

describe("who a turn acts for", () => {
	const member = { tenantId: "anthus", role: "member" };
	const turn = { tenantId: "anthus", turnId: "t", botId: "ada", channelId: "general" };

	it("is the member's role, a hand-off bot's role, or none", async () => {
		const memberships = {
			getMembership: async (_tenant: string, id: string) => (id === "ryan" ? member : null),
			getBot: async (_tenant: string, id: string) => (id === "writer" ? ({ botId: "writer" } as never) : null),
		} as never;
		expect((await operatorFactsResolver(memberships, { ...turn, promptAuthorId: "ryan" })()).role).toBe("member");
		expect((await operatorFactsResolver(memberships, { ...turn, promptAuthorId: "writer" })()).role).toBe(BOT_HANDOFF_ROLE);
		expect((await operatorFactsResolver(memberships, { ...turn, promptAuthorId: "stranger" })()).role).toBe("none");
		expect((await operatorFactsResolver(memberships, { ...turn, promptAuthorId: null })()).role).toBe("none");
	});
});
