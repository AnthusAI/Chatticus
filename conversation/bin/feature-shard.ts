import { existsSync, readFileSync } from "node:fs";
import { featurePathsOfShard } from "../features-support/feature-shards.ts";

const [, , shardNumberArgument, shardCountArgument] = process.argv;
const repositoryRoot = new URL("../../", import.meta.url);
const allFeaturePaths = readFileSync(new URL("features/cucumber-features.txt", repositoryRoot), "utf8")
	.split("\n")
	.map((line) => line.trim())
	.filter((line) => line !== "" && !line.startsWith("#"));
const durationsUrl = new URL("conversation/feature-durations.json", repositoryRoot);
const weights = existsSync(durationsUrl) ? JSON.parse(readFileSync(durationsUrl, "utf8")) : {};
console.log(featurePathsOfShard(allFeaturePaths, Number(shardNumberArgument), Number(shardCountArgument), weights).join("\n"));
