#!/usr/bin/env node

/**
 * Make OpenAI trust this AWS account and map each environment's function roles to its own OpenAI service account, then
 * store the resulting ids in SSM so the functions switch from the stored key to federation. Repeatable: it creates only
 * what is missing.
 *
 * Usage: `npx tsx bin/provision-openai-federation.ts --project-id proj_... --admin-key-file PATH [--environments development[,staging,production]] [--check] [--delete-existing-service-account-keys]`
 *
 * The OpenAI admin key is read from the file and nowhere else (not an argument, not a stored secret), is used for the
 * calls to OpenAI only, and is never printed. Delete the file afterwards and revoke the key in the OpenAI dashboard.
 * AWS credentials come from the ambient chain (AWS_PROFILE=chatticus-production). `--environments` is required: run development first and
 * verify a turn before naming staging and production. `--check` reads from OpenAI, lists what a real run would create, and
 * writes nothing.
 */
import { readFileSync } from "node:fs";
import { GetParameterCommand, PutParameterCommand, SSMClient } from "@aws-sdk/client-ssm";
import { createDryRunClient, createOpenAiAdminClient, provisionOpenAiFederation } from "../src/federation/provision-openai-federation.ts";

const ENVIRONMENTS = ["development", "staging", "production"] as const;

function argumentValue(name: string): string | undefined {
	const index = process.argv.indexOf(name);
	return index === -1 ? undefined : process.argv[index + 1];
}

async function readParameter(ssm: SSMClient, name: string): Promise<string> {
	const response = await ssm.send(new GetParameterCommand({ Name: name }));
	const value = response.Parameter?.Value ?? "";
	if (value === "") throw new Error(`The SSM parameter ${name} is empty.`);
	return value;
}

async function writeParameter(ssm: SSMClient, name: string, value: string): Promise<void> {
	await ssm.send(new PutParameterCommand({ Name: name, Value: value, Type: "String", Overwrite: true }));
}

async function main(): Promise<void> {
	const projectId = argumentValue("--project-id");
	const adminKeyFile = argumentValue("--admin-key-file");
	if (projectId === undefined || adminKeyFile === undefined) {
		throw new Error("Pass --project-id and --admin-key-file.");
	}
	const requestedArgument = argumentValue("--environments");
	if (requestedArgument === undefined) throw new Error("Pass --environments, for example development first.");
	const requested = requestedArgument.split(",");
	for (const environmentName of requested) {
		if (!(ENVIRONMENTS as readonly string[]).includes(environmentName)) throw new Error(`Unknown environment ${environmentName}.`);
	}
	const checkOnly = process.argv.includes("--check");
	const adminKey = readFileSync(adminKeyFile, "utf8").trim();
	const ssm = new SSMClient({ region: "us-east-1" });
	const environments = [];
	for (const environmentName of requested) {
		const prefix = `/chatticus/${environmentName}/thin-turn`;
		environments.push({
			environmentName,
			issuerUrl: await readParameter(ssm, `${prefix}/aws-outbound-issuer-url`),
			roleArns: (await readParameter(ssm, `${prefix}/openai-federation-role-arns`)).split(","),
		});
	}
	const client = createOpenAiAdminClient(adminKey);
	const results = await provisionOpenAiFederation(checkOnly ? createDryRunClient(client) : client, projectId, environments, {
		dryRun: checkOnly,
		deleteKeysOfExistingServiceAccounts: process.argv.includes("--delete-existing-service-account-keys"),
	});
	for (const result of results) {
		console.log(`${result.environmentName}: provider ${result.identityProviderId}, service account ${result.serviceAccountId}`);
		for (const action of result.actions) console.log(`  ${action}`);
		if (checkOnly) continue;
		const prefix = `/chatticus/${result.environmentName}/thin-turn`;
		await writeParameter(ssm, `${prefix}/openai-identity-provider-id`, result.identityProviderId);
		await writeParameter(ssm, `${prefix}/openai-service-account-id`, result.serviceAccountId);
	}
}

main().catch((error: unknown) => {
	console.error(error instanceof Error ? error.message : "Provisioning failed.");
	process.exit(1);
});
