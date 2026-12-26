import assert from "node:assert/strict";
import { After, Given, Then, When } from "@cucumber/cucumber";
import type { DataTable } from "@cucumber/cucumber";
import { startLongLivedWebHarness, type LongLivedWebHarness } from "../web-harness-runner.ts";
import type { ChatticusWorld } from "../world.ts";

const harnesses = new WeakMap<ChatticusWorld, LongLivedWebHarness>();

After(function (this: ChatticusWorld) {
	harnesses.get(this)?.close();
	harnesses.delete(this);
});

function harnessOf(world: ChatticusWorld): LongLivedWebHarness {
	const existing = harnesses.get(world);
	if (existing) return existing;
	const started = startLongLivedWebHarness("policy-panel-harness.ts", { TSX_TSCONFIG_PATH: "tsconfig.harness.json" });
	harnesses.set(world, started);
	return started;
}

async function configure(world: ChatticusWorld, role: string, status: number, rows: Array<Record<string, string>>): Promise<void> {
	const denials = rows.map((row, index) => ({
		denial_id: `denial-${index}`,
		bot_id: row.bot,
		channel_id: row.channel,
		turn_id: `turn-${index}`,
		acting_user: "ryan",
		layer: "operator",
		tool_name: row.tool,
		rule_identifiers: [row.rule],
		reason: `Blocked by organization policy rule "${row.rule}".`,
		occurred_at: "2026-12-26T18:42:00.000Z",
	}));
	await harnessOf(world).send({ op: "configure", role, status, denials });
}

Given("the policy panel for an owner whose organization has these refusals:", async function (this: ChatticusWorld, table: DataTable) {
	await configure(this, "owner", 200, table.hashes());
});

Given("the policy panel for a member whose organization has these refusals:", async function (this: ChatticusWorld, table: DataTable) {
	await configure(this, "member", 200, table.hashes());
});

Given("the policy panel for an owner whose policy log answers with status {int}", async function (this: ChatticusWorld, status: number) {
	await configure(this, "owner", status, []);
});

When("the policy panel loads", async function (this: ChatticusWorld) {
	await harnessOf(this).send({ op: "load" });
});

Then("the policy panel shows {string}", async function (this: ChatticusWorld, text: string) {
	const { text: shown } = await harnessOf(this).send<{ text: string }>({ op: "state" });
	assert.ok(shown.includes(text), `The policy panel does not show "${text}". It shows: ${shown}`);
});
