import { existsSync, readFileSync } from "node:fs";
import { featurePathsOfShard } from "./features-support/feature-shards.ts";

const featureListUrl = new URL("../features/cucumber-features.txt", import.meta.url);
const featureDurationsUrl = new URL("./feature-durations.json", import.meta.url);

const repositoryRelativeFeaturePaths = readFileSync(featureListUrl, "utf8")
	.split("\n")
	.map((line) => line.trim())
	.filter((line) => line !== "" && !line.startsWith("#"));

const weightsByFeaturePath = existsSync(featureDurationsUrl) ? JSON.parse(readFileSync(featureDurationsUrl, "utf8")) : {};

const shardNumber = Number(process.env.CHATTICUS_FEATURE_SHARD ?? "1");
const shardCount = Number(process.env.CHATTICUS_FEATURE_SHARD_COUNT ?? "1");

const cucumberFeaturePaths = featurePathsOfShard(repositoryRelativeFeaturePaths, shardNumber, shardCount, weightsByFeaturePath).map(
	(line) => `../${line}`,
);

export default {
	paths: cucumberFeaturePaths,
	import: ["features-support/**/*.ts"],
	format: ["progress", "summary"],
	parallel: 4,
};
