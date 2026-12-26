import { GetParameterCommand, SSMClient } from "@aws-sdk/client-ssm";
import { GetWebIdentityTokenCommand, STSClient } from "@aws-sdk/client-sts";

/** The part of an SSM client this helper uses. */
export interface ParameterReader {
	send(command: GetParameterCommand): Promise<{ Parameter?: { Value?: string } }>;
}

export const OPENAI_API_KEY_MAXIMUM_AGE_MILLISECONDS = 5 * 60 * 1000;
export const OPENAI_FEDERATION_AUDIENCE = "https://api.openai.com/v1";
export const OPENAI_FEDERATION_TOKEN_EXCHANGE_URL = "https://auth.openai.com/oauth/token";
const FEDERATION_SUBJECT_TOKEN_SECONDS = 300;
const FEDERATION_EXCHANGE_TIMEOUT_MILLISECONDS = 10_000;
export const OPENAI_FEDERATION_RENEWAL_CHECK_MILLISECONDS = 30_000;
const TOKEN_EXCHANGE_GRANT_TYPE = "urn:ietf:params:oauth:grant-type:token-exchange";
const JWT_SUBJECT_TOKEN_TYPE = "urn:ietf:params:oauth:token-type:jwt";

/** What a workload needs to trade its AWS identity for a short-lived OpenAI access token. */
export interface OpenAiFederationDependencies {
	/** An AWS-signed identity token for the audience OpenAI expects, issued to the calling IAM role. */
	subjectToken(): Promise<string>;
	fetch: typeof fetch;
}

export function defaultOpenAiFederationDependencies(): OpenAiFederationDependencies {
	const securityTokenService = new STSClient({});
	return {
		subjectToken: async () => {
			const response = await securityTokenService.send(
				new GetWebIdentityTokenCommand({
					Audience: [OPENAI_FEDERATION_AUDIENCE],
					SigningAlgorithm: "ES384",
					DurationSeconds: FEDERATION_SUBJECT_TOKEN_SECONDS,
				}),
			);
			if (!response.WebIdentityToken) throw new Error("AWS returned no web identity token.");
			return response.WebIdentityToken;
		},
		fetch: (input, init) => fetch(input, init),
	};
}

type HeldKeyRecord = { readonly source: string; readonly refreshAtMilliseconds: number };

const RENEWAL_RETRY_PAUSE_MILLISECONDS = 30_000;

const retryNotBeforeByEnvironment = new WeakMap<Record<string, string | undefined>, number>();
const renewalInFlightByEnvironment = new WeakMap<Record<string, string | undefined>, Promise<void>>();

let sharedParameterReader: ParameterReader | undefined;
function defaultParameterReader(): ParameterReader {
	sharedParameterReader ??= new SSMClient({});
	return sharedParameterReader;
}

const heldKeyByEnvironment = new WeakMap<Record<string, string | undefined>, HeldKeyRecord>();

function recordHeldKey(environment: Record<string, string | undefined>, source: string, refreshAtMilliseconds: number): void {
	const previous = heldKeyByEnvironment.get(environment);
	if (previous?.source !== source) {
		console.log(JSON.stringify({ component: "openai-key", event: "credential_source", source }));
	}
	heldKeyByEnvironment.set(environment, { source, refreshAtMilliseconds });
}

async function readOptionalParameter(reader: ParameterReader, name: string): Promise<string> {
	try {
		const response = await reader.send(new GetParameterCommand({ Name: name, WithDecryption: true }));
		return response.Parameter?.Value ?? "";
	} catch (error) {
		if (error instanceof Error && error.name === "ParameterNotFound") return "";
		throw error;
	}
}

async function exchangeForAccessToken(
	identityProviderId: string,
	serviceAccountId: string,
	dependencies: OpenAiFederationDependencies,
): Promise<{ readonly accessToken: string; readonly lifetimeSeconds: number }> {
	const subjectToken = await dependencies.subjectToken();
	const response = await dependencies.fetch(OPENAI_FEDERATION_TOKEN_EXCHANGE_URL, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({
			grant_type: TOKEN_EXCHANGE_GRANT_TYPE,
			subject_token: subjectToken,
			subject_token_type: JWT_SUBJECT_TOKEN_TYPE,
			identity_provider_id: identityProviderId,
			service_account_id: serviceAccountId,
		}),
		redirect: "manual",
		signal: AbortSignal.timeout(FEDERATION_EXCHANGE_TIMEOUT_MILLISECONDS),
	});
	if (!response.ok) throw new Error(`The OpenAI token exchange answered ${response.status}.`);
	let body: { access_token?: unknown; expires_in?: unknown };
	try {
		body = (await response.json()) as { access_token?: unknown; expires_in?: unknown };
	} catch {
		throw new Error("The OpenAI token exchange answered with something that is not JSON.");
	}
	if (typeof body.access_token !== "string" || body.access_token.trim() === "") {
		throw new Error("The OpenAI token exchange returned no access token.");
	}
	const announcedLifetimeSeconds = typeof body.expires_in === "number" && body.expires_in > 0 ? body.expires_in : FEDERATION_SUBJECT_TOKEN_SECONDS;
	const lifetimeSeconds = Math.min(announcedLifetimeSeconds, FEDERATION_SUBJECT_TOKEN_SECONDS);
	return { accessToken: body.access_token, lifetimeSeconds };
}

/**
 * Put a working OpenAI credential into `OPENAI_API_KEY`, where pi-ai and the model gateway read it.
 *
 * When both federation parameters named in `OPENAI_IDENTITY_PROVIDER_ID_PARAMETER` and `OPENAI_SERVICE_ACCOUNT_ID_PARAMETER`
 * hold values, the credential is a short-lived OpenAI access token obtained with this function's AWS identity, and no
 * long-lived key is involved. Otherwise it is the SecureString named in `OPENAI_API_KEY_PARAMETER`. With neither named
 * (local runs) nothing happens and `OPENAI_API_KEY` keeps whatever it holds.
 *
 * @returns Whether the held credential changed.
 */
export async function refreshOpenAiApiKey(
	environment: Record<string, string | undefined> = process.env,
	reader: ParameterReader = defaultParameterReader(),
	nowMilliseconds: number = Date.now(),
	federation: () => OpenAiFederationDependencies = defaultOpenAiFederationDependencies,
): Promise<boolean> {
	const identityProviderParameter = environment.OPENAI_IDENTITY_PROVIDER_ID_PARAMETER ?? "";
	const serviceAccountParameter = environment.OPENAI_SERVICE_ACCOUNT_ID_PARAMETER ?? "";
	if (identityProviderParameter !== "" && serviceAccountParameter !== "") {
		const identityProviderId = await readOptionalParameter(reader, identityProviderParameter);
		const serviceAccountId = await readOptionalParameter(reader, serviceAccountParameter);
		if (identityProviderId !== "" && serviceAccountId !== "") {
			const { accessToken, lifetimeSeconds } = await exchangeForAccessToken(identityProviderId, serviceAccountId, federation());
			const changed = environment.OPENAI_API_KEY !== accessToken;
			environment.OPENAI_API_KEY = accessToken;
			recordHeldKey(environment, "federation", nowMilliseconds + (lifetimeSeconds * 1000) / 2);
			return changed;
		}
	}
	const parameterName = environment.OPENAI_API_KEY_PARAMETER ?? "";
	if (parameterName === "") return false;
	const value = await readOptionalParameter(reader, parameterName);
	if (value === "") {
		throw new Error(`The SSM parameter ${parameterName} has no value.`);
	}
	const changed = environment.OPENAI_API_KEY !== value;
	environment.OPENAI_API_KEY = value;
	recordHeldKey(environment, "stored_key", nowMilliseconds + OPENAI_API_KEY_MAXIMUM_AGE_MILLISECONDS);
	return changed;
}

/**
 * Make sure `OPENAI_API_KEY` holds a credential that is not due for renewal: a stored key read no more than five minutes
 * ago, or a federated access token before half its lifetime has passed. When a renewal fails but a credential was held
 * before, the held one is kept and the failure is logged rather than thrown.
 */
export async function ensureFreshOpenAiApiKey(
	environment: Record<string, string | undefined> = process.env,
	reader: ParameterReader = defaultParameterReader(),
	nowMilliseconds: number = Date.now(),
	federation: () => OpenAiFederationDependencies = defaultOpenAiFederationDependencies,
): Promise<void> {
	const namesCredentialSource = (environment.OPENAI_API_KEY_PARAMETER ?? "") !== "" || (environment.OPENAI_IDENTITY_PROVIDER_ID_PARAMETER ?? "") !== "";
	if (!namesCredentialSource) return;
	const previous = heldKeyByEnvironment.get(environment);
	if (previous !== undefined && nowMilliseconds < previous.refreshAtMilliseconds) return;
	const inFlight = renewalInFlightByEnvironment.get(environment);
	if (inFlight !== undefined) return inFlight;
	const pausedUntil = retryNotBeforeByEnvironment.get(environment);
	if (pausedUntil !== undefined && nowMilliseconds < pausedUntil) {
		if (previous === undefined) throw new Error("The model credential could not be obtained a moment ago; waiting before trying again.");
		return;
	}
	const renewal = (async () => {
		try {
			await refreshOpenAiApiKey(environment, reader, nowMilliseconds, federation);
			retryNotBeforeByEnvironment.delete(environment);
		} catch (error) {
			retryNotBeforeByEnvironment.set(environment, nowMilliseconds + RENEWAL_RETRY_PAUSE_MILLISECONDS);
			if (previous === undefined) throw error;
			console.log(JSON.stringify({ component: "openai-key", event: "refresh_failed_keeping_held_key", errorName: error instanceof Error ? error.name : "unknown", message: error instanceof Error ? error.message : "" }));
		}
	})().finally(() => renewalInFlightByEnvironment.delete(environment));
	renewalInFlightByEnvironment.set(environment, renewal);
	return renewal;
}

/**
 * Keep the credential fresh while long work runs inside one invocation, such as a turn that outlasts a federated token.
 *
 * @returns A function that stops the renewal.
 */
export function keepOpenAiApiKeyFresh(
	environment: Record<string, string | undefined> = process.env,
	reader: ParameterReader = defaultParameterReader(),
	federation: () => OpenAiFederationDependencies = defaultOpenAiFederationDependencies,
): () => void {
	const timer = setInterval(() => {
		void ensureFreshOpenAiApiKey(environment, reader, Date.now(), federation).catch(() => undefined);
	}, OPENAI_FEDERATION_RENEWAL_CHECK_MILLISECONDS);
	timer.unref();
	return () => clearInterval(timer);
}
