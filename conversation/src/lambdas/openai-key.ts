import { GetParameterCommand, SSMClient } from "@aws-sdk/client-ssm";

/** The part of an SSM client this helper uses. */
export interface ParameterReader {
	send(command: GetParameterCommand): Promise<{ Parameter?: { Value?: string } }>;
}

export const OPENAI_API_KEY_MAXIMUM_AGE_MILLISECONDS = 5 * 60 * 1000;

const lastReadAtByEnvironment = new WeakMap<Record<string, string | undefined>, { readonly parameterName: string; readonly readAtMilliseconds: number }>();

/**
 * Read the OpenAI API key from the SSM SecureString named in `OPENAI_API_KEY_PARAMETER` into `OPENAI_API_KEY` for pi-ai.
 * Nothing happens when no parameter is named (local runs keep whatever `OPENAI_API_KEY` holds).
 *
 * @returns Whether the held value changed.
 */
export async function refreshOpenAiApiKey(
	environment: Record<string, string | undefined> = process.env,
	reader: ParameterReader = new SSMClient({}),
	nowMilliseconds: number = Date.now(),
): Promise<boolean> {
	const parameterName = environment.OPENAI_API_KEY_PARAMETER ?? "";
	if (parameterName === "") return false;
	const response = await reader.send(new GetParameterCommand({ Name: parameterName, WithDecryption: true }));
	const value = response.Parameter?.Value ?? "";
	if (value === "") {
		throw new Error(`The SSM parameter ${parameterName} has no value.`);
	}
	const changed = environment.OPENAI_API_KEY !== value;
	environment.OPENAI_API_KEY = value;
	lastReadAtByEnvironment.set(environment, { parameterName, readAtMilliseconds: nowMilliseconds });
	return changed;
}

/**
 * Make sure `OPENAI_API_KEY` holds a value read from the named parameter no more than five minutes ago, so a rotated key
 * takes effect in a warm function without a restart. When a refresh fails but a previously read value is held, the held
 * value is kept and the failure is returned to the caller's log rather than thrown.
 */
export async function ensureFreshOpenAiApiKey(
	environment: Record<string, string | undefined> = process.env,
	reader: ParameterReader = new SSMClient({}),
	nowMilliseconds: number = Date.now(),
): Promise<void> {
	const parameterName = environment.OPENAI_API_KEY_PARAMETER ?? "";
	if (parameterName === "") return;
	const previous = lastReadAtByEnvironment.get(environment);
	const stillFresh =
		previous !== undefined &&
		previous.parameterName === parameterName &&
		nowMilliseconds - previous.readAtMilliseconds < OPENAI_API_KEY_MAXIMUM_AGE_MILLISECONDS;
	if (stillFresh) return;
	try {
		await refreshOpenAiApiKey(environment, reader, nowMilliseconds);
	} catch (error) {
		if (previous === undefined) throw error;
		console.log(JSON.stringify({ component: "openai-key", event: "refresh_failed_keeping_held_key", errorName: error instanceof Error ? error.name : "unknown" }));
	}
}
