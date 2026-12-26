import assert from "node:assert/strict";
import { After, Then, When } from "@cucumber/cucumber";
import { startLongLivedWebHarness, type LongLivedWebHarness } from "../web-harness-runner.ts";
import type { ChatticusWorld } from "../world.ts";

const harnesses = new WeakMap<ChatticusWorld, LongLivedWebHarness>();
const cardTexts = new WeakMap<ChatticusWorld, string>();

After(function (this: ChatticusWorld) {
	harnesses.get(this)?.close();
	harnesses.delete(this);
});

async function render(world: ChatticusWorld, tool: string, ok: boolean, output: string): Promise<void> {
	let harness = harnesses.get(world);
	if (!harness) {
		harness = startLongLivedWebHarness("tool-card-harness.ts", { TSX_TSCONFIG_PATH: "tsconfig.harness.json" });
		harnesses.set(world, harness);
	}
	const { text } = await harness.send<{ text: string }>({ op: "render", tool, ok, output });
	cardTexts.set(world, text);
}

When("the tool {string} fails with the output:", async function (this: ChatticusWorld, tool: string, output: string) {
	await render(this, tool, false, output.trim());
});

When("the tool {string} succeeds with the output:", async function (this: ChatticusWorld, tool: string, output: string) {
	await render(this, tool, true, output.trim());
});

const shownText = (world: ChatticusWorld): string => {
	const text = cardTexts.get(world);
	assert.ok(text !== undefined, "No tool card was rendered.");
	return text;
};

Then("the card shows {string}", function (this: ChatticusWorld, text: string) {
	assert.ok(shownText(this).includes(text), `The card does not show "${text}". It shows: ${shownText(this)}`);
});

Then("the card does not show {string}", function (this: ChatticusWorld, text: string) {
	assert.ok(!shownText(this).includes(text), `The card shows "${text}": ${shownText(this)}`);
});
