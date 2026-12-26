import assert from "node:assert/strict";
import { Given, Then, When } from "@cucumber/cucumber";
import { runModelKeyProbe, type ModelProviderAnswer } from "../../src/lambdas/model-key-probe-run.ts";
import { capturedConsoleLines } from "../log-capture-support.ts";
import type { ChatticusWorld } from "../world.ts";
import { currentTurnOf } from "./model.steps.ts";

type EmbeddedMetricLine = Record<string, unknown> & { _aws: { CloudWatchMetrics: Array<{ Namespace: string; Dimensions: string[][]; Metrics: Array<{ Name: string }> }> } };

function embeddedMetricLinesOf(world: ChatticusWorld, metricName: string): EmbeddedMetricLine[] {
	return capturedConsoleLines(world)
		.filter((line) => line.startsWith("{") && line.includes('"_aws"'))
		.map((line) => JSON.parse(line) as EmbeddedMetricLine)
		.filter((line) => line._aws.CloudWatchMetrics[0]!.Metrics[0]!.Name === metricName);
}

Then("one turn outcome metric {string} was written for the turn", function (this: ChatticusWorld, metricName: string) {
	const lines = embeddedMetricLinesOf(this, metricName);
	assert.equal(lines.length, 1, capturedConsoleLines(this).join("\n"));
	assert.equal(lines[0]![metricName], 1);
	assert.equal(lines[0]!.turn_id, currentTurnOf(this));
});

Then(
	"one turn outcome metric {string} with failure class {string} was written for the turn",
	function (this: ChatticusWorld, metricName: string, failureClass: string) {
		const lines = embeddedMetricLinesOf(this, metricName);
		assert.equal(lines.length, 1, capturedConsoleLines(this).join("\n"));
		assert.equal(lines[0]!.FailureClass, failureClass);
		assert.deepEqual(lines[0]!._aws.CloudWatchMetrics[0]!.Dimensions, [["FailureClass"]]);
		assert.equal(lines[0]!.turn_id, currentTurnOf(this));
	},
);

Then("no turn outcome metric {string} was written", function (this: ChatticusWorld, metricName: string) {
	assert.deepEqual(embeddedMetricLinesOf(this, metricName), []);
});

Then("the turn outcome metric lines name only the turn", function (this: ChatticusWorld) {
	const lines = [...embeddedMetricLinesOf(this, "TurnsFailed"), ...embeddedMetricLinesOf(this, "TurnsCompleted")];
	assert.ok(lines.length > 0, "No turn outcome metric was written.");
	for (const line of lines) {
		const names = Object.keys(line).filter((name) => name !== "_aws").sort();
		assert.ok(
			names.every((name) => ["FailureClass", "TurnsFailed", "TurnsCompleted", "turn_id"].includes(name)),
			`Unexpected fields: ${names.join(", ")}`,
		);
	}
});

Then("one metric {string} was written", function (this: ChatticusWorld, metricName: string) {
	assert.equal(embeddedMetricLinesOf(this, metricName).length, 1, capturedConsoleLines(this).join("\n"));
});

const STORED_WORKING_KEY = "sk-working-key-0000000000";
const STORED_REJECTED_KEY = "sk-rejected-key-1111111111";

type ProbeScenario = { storedKey: string | null; ranWithKeys: string[]; lines: string[]; originalInfo: typeof console.info; originalLog: typeof console.log };
const probeScenarios = new WeakMap<ChatticusWorld, ProbeScenario>();

function probeScenarioOf(world: ChatticusWorld): ProbeScenario {
	let scenario = probeScenarios.get(world);
	if (scenario === undefined) {
		scenario = { storedKey: STORED_WORKING_KEY, ranWithKeys: [], lines: [], originalInfo: console.info, originalLog: console.log };
		probeScenarios.set(world, scenario);
	}
	return scenario;
}

const providerAcceptsOnlyTheWorkingKey = async (apiKey: string): Promise<ModelProviderAnswer> =>
	apiKey === STORED_WORKING_KEY ? { status: 200, errorCode: null } : { status: 401, errorCode: "invalid_api_key" };

Given("the model provider accepts the stored key", function (this: ChatticusWorld) {
	probeScenarioOf(this).storedKey = STORED_WORKING_KEY;
});

Given("the model provider rejects the stored key", function (this: ChatticusWorld) {
	probeScenarioOf(this).storedKey = STORED_REJECTED_KEY;
});

Given("the stored key cannot be read", function (this: ChatticusWorld) {
	probeScenarioOf(this).storedKey = null;
});

async function runProbeCapturingOutput(world: ChatticusWorld): Promise<void> {
	const scenario = probeScenarioOf(world);
	const capture = (...parts: unknown[]) => void scenario.lines.push(parts.map(String).join(" "));
	console.info = capture;
	console.log = capture;
	try {
		await runModelKeyProbe({
			readCurrentKey: async () => {
				if (scenario.storedKey === null) throw new Error("The parameter is missing.");
				return scenario.storedKey;
			},
			askProviderToListModels: providerAcceptsOnlyTheWorkingKey,
		});
	} finally {
		console.info = scenario.originalInfo;
		console.log = scenario.originalLog;
	}
}

When("the model key probe runs", async function (this: ChatticusWorld) {
	probeScenarioOf(this).lines.length = 0;
	await runProbeCapturingOutput(this);
});

Given("the model key probe ran", async function (this: ChatticusWorld) {
	await runProbeCapturingOutput(this);
});

When("the stored key is replaced by a working key", function (this: ChatticusWorld) {
	probeScenarioOf(this).storedKey = STORED_WORKING_KEY;
	probeScenarioOf(this).lines.length = 0;
});

Then("the probe writes {string} with value {int}", function (this: ChatticusWorld, metricName: string, value: number) {
	const written = probeScenarioOf(this)
		.lines.filter((line) => line.startsWith("{") && line.includes('"_aws"'))
		.map((line) => JSON.parse(line) as Record<string, unknown>)
		.filter((line) => metricName in line);
	assert.equal(written.length, 1, probeScenarioOf(this).lines.join("\n"));
	assert.equal(written[0]![metricName], value);
});

Then("no log line of the probe contains the stored key", function (this: ChatticusWorld) {
	const scenario = probeScenarioOf(this);
	assert.ok(scenario.lines.length > 0, "The probe wrote no lines.");
	for (const line of scenario.lines) assert.ok(!line.includes(scenario.storedKey!), line);
});
