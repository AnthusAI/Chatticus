import { SSMClient } from "@aws-sdk/client-ssm";
import { ensureFreshOpenAiApiKey } from "./openai-key.ts";
import { runModelKeyProbe } from "./model-key-probe-run.ts";

const PROBE_TIMEOUT_MILLISECONDS = 10_000;
const MODEL_LISTING_URL = "https://api.openai.com/v1/models";

const ssm = new SSMClient({});

async function readCurrentKey(): Promise<string> {
	await ensureFreshOpenAiApiKey(process.env, ssm);
	const value = process.env.OPENAI_API_KEY ?? "";
	if (value === "") throw new Error("There is no model credential.");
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
	return { succeeded: await runModelKeyProbe({ readCurrentKey, askProviderToListModels }) };
}
