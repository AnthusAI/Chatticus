import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Given, Then } from "@cucumber/cucumber";
import {
	evaluateIndependentReviewGate,
	parsePathPatterns,
} from "../../../.github/scripts/independent-review-gate.mjs";
import type { ChatticusWorld } from "../world.ts";

const HEAD_COMMIT = "1111111111111111111111111111111111111111";
const EARLIER_COMMIT = "2222222222222222222222222222222222222222";
const RISKY_PATH_LIST_URL = new URL("../../../.github/independent-review-paths.txt", import.meta.url);

interface PullRequestUnderReview {
	changedFiles: string[];
	comments: { body: string; authorLogin: string }[];
}

const pullRequests = new WeakMap<ChatticusWorld, PullRequestUnderReview>();

function pullRequestOf(world: ChatticusWorld): PullRequestUnderReview {
	const pullRequest = pullRequests.get(world);
	assert.ok(pullRequest, "No pull request was set up.");
	return pullRequest;
}

function gateResultOf(world: ChatticusWorld) {
	const pullRequest = pullRequestOf(world);
	return evaluateIndependentReviewGate({
		changedFiles: pullRequest.changedFiles,
		headCommit: HEAD_COMMIT,
		comments: pullRequest.comments,
		pathPatterns: parsePathPatterns(readFileSync(RISKY_PATH_LIST_URL, "utf8")),
		trustedLogins: ["reviewer"],
	});
}

Given("a pull request that changes only {string}", function (this: ChatticusWorld, file: string) {
	pullRequests.set(this, { changedFiles: [file], comments: [] });
});

Given("a pull request that changes {string}", function (this: ChatticusWorld, file: string) {
	pullRequests.set(this, { changedFiles: [file], comments: [] });
});

Given("no review comment names its head commit", function (this: ChatticusWorld) {
	assert.deepEqual(pullRequestOf(this).comments, []);
});

Given("a comment {string} names its head commit", function (this: ChatticusWorld, verdict: string) {
	pullRequestOf(this).comments.push({ body: `${verdict} ${HEAD_COMMIT}\nChecked the diff.`, authorLogin: "reviewer" });
});

Given("a comment {string} names an earlier commit", function (this: ChatticusWorld, verdict: string) {
	pullRequestOf(this).comments.push({ body: `${verdict} ${EARLIER_COMMIT}`, authorLogin: "reviewer" });
});

Given("a comment {string} from a stranger names its head commit", function (this: ChatticusWorld, verdict: string) {
	pullRequestOf(this).comments.push({ body: `${verdict} ${HEAD_COMMIT}`, authorLogin: "stranger" });
});

Then("the independent review gate passes", function (this: ChatticusWorld) {
	const result = gateResultOf(this);
	assert.equal(result.passes, true, result.message);
});

Then("the independent review gate fails", function (this: ChatticusWorld) {
	assert.equal(gateResultOf(this).passes, false);
});

Then("the failure lists {string}", function (this: ChatticusWorld, file: string) {
	assert.ok(gateResultOf(this).message.includes(`  - ${file}`), gateResultOf(this).message);
});
