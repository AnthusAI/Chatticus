import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { featurePathsOfShard } from "../features-support/feature-shards.ts";

const allFeaturePaths = readFileSync(new URL("../../features/cucumber-features.txt", import.meta.url), "utf8")
	.split("\n")
	.map((line) => line.trim())
	.filter((line) => line !== "" && !line.startsWith("#"));

describe("feature shards", () => {
	for (let shardCount = 1; shardCount <= 8; shardCount += 1) {
		it(`put every feature in exactly one of ${shardCount} shards`, () => {
			const placed = Array.from({ length: shardCount }, (_, index) => featurePathsOfShard(allFeaturePaths, index + 1, shardCount, {})).flat();
			expect([...placed].sort()).toEqual([...allFeaturePaths].sort());
		});
	}

	it("balance by recorded weight", () => {
		const weights = { a: 10, b: 5, c: 5 };
		expect(featurePathsOfShard(["a", "b", "c"], 1, 2, weights)).toEqual(["a"]);
		expect(featurePathsOfShard(["a", "b", "c"], 2, 2, weights)).toEqual(["b", "c"]);
	});

	it("reject a shard outside the count", () => {
		expect(() => featurePathsOfShard(allFeaturePaths, 3, 2, {})).toThrow();
	});
});
