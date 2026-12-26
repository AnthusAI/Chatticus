import { describe, expect, it } from "vitest";
import { HOST_POLICY_UNREACHABLE_REASON } from "../src/policy/dogwood/remote-operator-policy.ts";
import { OperatorPolicyDecider, POLICY_UNAVAILABLE_REASON, POLICY_UNKNOWN_TOOL_REASON } from "../src/policy/dogwood/operator-policy-decider.ts";
import { PLATFORM_OPERATOR_POLICY_SOURCE, ruleIdentifiersOf } from "../src/policy/dogwood/operator-policy.ts";
import { InMemoryPolicyHistoryStore } from "../src/policy/dogwood/policy-history-store.ts";
import { DOGWOOD_TOOL_INPUT_FIELDS, buildToolActionSchema, programNameOfCommand } from "../src/policy/dogwood/tool-action-schema.ts";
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
		expect(programNameOfCommand("")).toBe("other");
		expect(programNameOfCommand("$(whoami)")).toBe("other");
	});
});

describe("a rule that fails while it is evaluated", () => {
	it("denies the call instead of letting the permit rule allow it", async () => {
		const failingForbid = `
@id("allow_unless_forbidden")
permit(principal, action, resource);

@id("forbid_when_the_command_is_long")
forbid(principal, action == Tactus::Action::"tool.read_workspace", resource)
when { context.input.missing_attribute == "x" };
`;
		const decider = deciderOver(new InMemoryPolicyHistoryStore(), 1_800_000_000_000, failingForbid);
		expect(await decider.decide("read_workspace", { path: "/workspace/a.txt" })).toMatchObject({ allowed: false, reason: POLICY_UNAVAILABLE_REASON });
		await decider.dispose();
	});
});
