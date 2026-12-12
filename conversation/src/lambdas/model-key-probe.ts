import { GetParameterCommand, SSMClient } from "@aws-sdk/client-ssm";
import { runModelKeyProbe } from "./model-key-probe-run.ts";

const PROBE_TIMEOUT_MILLISECONDS = 10_000;
const MODEL_LISTING_URL = "https://api.openai.com/v1/models";

const ssm = new SSMClient({});

async function readStoredKey(): Promise<string> {
	const parameterName = process.env.OPENAI_API_KEY_PARAMETER ?? "";
	if (parameterName === "") throw new Error("OPENAI_API_KEY_PARAMETER is not set.");
	const response = await ssm.send(new GetParameterCommand({ Name: parameterName, WithDecryption: true }));
	const value = response.Parameter?.Value ?? "";
	if (value === "") throw new Error("The stored model key is empty.");
	return value;
}

async function askProviderToListModels(apiKey: string): Promise<{ status: number; errorCode: string | null }> {
	const response = await fetch(MODEL_LISTING_URL, {
		headers: { authorization: `Bearer ${apiKey}` },
		signal: AbortSignal.timeout(PROBE_TIMEOUT_MILLISECONDS),
	});
	if (response.ok) return { status: response.status, errorCode: null };
	const body = (await response.json().catch(() => null)) as { error?: { code?: string | null } } | null;
	return { status: response.status, errorCode: body?.error?.code ?? null };
}

export async function handler(): Promise<{ succeeded: boolean }> {
	return { succeeded: await runModelKeyProbe({ readStoredKey, askProviderToListModels }) };
}
