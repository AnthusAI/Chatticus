import type { GetParameterCommand } from "@aws-sdk/client-ssm";
import { describe, expect, it } from "vitest";
import { ensureFreshOpenAiApiKey, OPENAI_FEDERATION_AUDIENCE, OPENAI_API_KEY_MAXIMUM_AGE_MILLISECONDS, refreshOpenAiApiKey } from "../src/lambdas/openai-key.ts";

function fakeReader(initialValue: string | undefined, valuesByName: Record<string, string> = {}) {
	const names: string[] = [];
	const state = { value: initialValue, failing: false };
	return {
		names,
		state,
		async send(command: GetParameterCommand) {
			const name = command.input.Name ?? "";
			names.push(name);
			if (state.failing) throw new Error("ssm unavailable");
			if (name in valuesByName) return { Parameter: { Value: valuesByName[name] } };
			if (name.startsWith("/federation/")) throw Object.assign(new Error("not found"), { name: "ParameterNotFound" });
			return { Parameter: state.value === undefined ? undefined : { Value: state.value } };
		},
	};
}

function fakeFederation(accessTokens: string[], expiresIn = 300) {
	const requests: { url: string; body: Record<string, string> }[] = [];
	let subjectTokensIssued = 0;
	return {
		requests,
		dependencies: () => ({
			subjectToken: async () => `subject-${++subjectTokensIssued}`,
			fetch: (async (input: unknown, init?: { body?: string }) => {
				requests.push({ url: String(input), body: JSON.parse(init?.body ?? "{}") });
				return new Response(JSON.stringify({ access_token: accessTokens[requests.length - 1], expires_in: expiresIn }), { status: 200 });
			}) as unknown as typeof fetch,
		}),
	};
}

const FEDERATION_ENVIRONMENT = () => ({
	OPENAI_API_KEY_PARAMETER: "/k",
	OPENAI_IDENTITY_PROVIDER_ID_PARAMETER: "/federation/provider",
	OPENAI_SERVICE_ACCOUNT_ID_PARAMETER: "/federation/account",
});
const FEDERATION_VALUES = { "/federation/provider": "idp_1", "/federation/account": "svc_1" };

describe("refreshOpenAiApiKey", () => {
	it("reads the parameter and reports a change", async () => {
		const environment: Record<string, string | undefined> = { OPENAI_API_KEY_PARAMETER: "/chatticus/development/key" };
		const reader = fakeReader("sk-test");
		expect(await refreshOpenAiApiKey(environment, reader)).toBe(true);
		expect(await refreshOpenAiApiKey(environment, reader)).toBe(false);
		expect(environment.OPENAI_API_KEY).toBe("sk-test");
	});

	it("does nothing when no parameter is named", async () => {
		const environment: Record<string, string | undefined> = { OPENAI_API_KEY: "local" };
		const reader = fakeReader("other");
		expect(await refreshOpenAiApiKey(environment, reader)).toBe(false);
		expect(environment.OPENAI_API_KEY).toBe("local");
		expect(reader.names).toEqual([]);
	});

	it("fails clearly when the parameter is missing", async () => {
		await expect(refreshOpenAiApiKey({ OPENAI_API_KEY_PARAMETER: "/missing" }, fakeReader(undefined))).rejects.toThrow(
			"The SSM parameter /missing has no value.",
		);
	});
});

describe("ensureFreshOpenAiApiKey", () => {
	it("does not re-read within five minutes and picks up a rotated key after", async () => {
		const environment: Record<string, string | undefined> = { OPENAI_API_KEY_PARAMETER: "/k" };
		const reader = fakeReader("first");
		await ensureFreshOpenAiApiKey(environment, reader, 0);
		reader.state.value = "second";
		await ensureFreshOpenAiApiKey(environment, reader, OPENAI_API_KEY_MAXIMUM_AGE_MILLISECONDS - 1);
		expect(environment.OPENAI_API_KEY).toBe("first");
		await ensureFreshOpenAiApiKey(environment, reader, OPENAI_API_KEY_MAXIMUM_AGE_MILLISECONDS);
		expect(environment.OPENAI_API_KEY).toBe("second");
	});

	it("keeps the held key when a later refresh fails", async () => {
		const environment: Record<string, string | undefined> = { OPENAI_API_KEY_PARAMETER: "/k" };
		const reader = fakeReader("first");
		await ensureFreshOpenAiApiKey(environment, reader, 0);
		reader.state.failing = true;
		await ensureFreshOpenAiApiKey(environment, reader, OPENAI_API_KEY_MAXIMUM_AGE_MILLISECONDS);
		expect(environment.OPENAI_API_KEY).toBe("first");
	});

	it("fails when the first read fails", async () => {
		const reader = fakeReader("first");
		reader.state.failing = true;
		await expect(ensureFreshOpenAiApiKey({ OPENAI_API_KEY_PARAMETER: "/k" }, reader, 0)).rejects.toThrow("ssm unavailable");
	});
});

describe("federation", () => {
	it("trades the AWS identity for an access token and holds it as the credential", async () => {
		const environment: Record<string, string | undefined> = FEDERATION_ENVIRONMENT();
		const federation = fakeFederation(["access-one"]);
		const changed = await refreshOpenAiApiKey(environment, fakeReader("stored", FEDERATION_VALUES), 0, federation.dependencies);
		expect(changed).toBe(true);
		expect(environment.OPENAI_API_KEY).toBe("access-one");
		expect(federation.requests).toEqual([
			{
				url: "https://auth.openai.com/oauth/token",
				body: {
					grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
					subject_token: "subject-1",
					subject_token_type: "urn:ietf:params:oauth:token-type:jwt",
					identity_provider_id: "idp_1",
					service_account_id: "svc_1",
				},
			},
		]);
		expect(OPENAI_FEDERATION_AUDIENCE).toBe("https://api.openai.com/v1");
	});

	it("renews the access token once half of its five minute lifetime has passed", async () => {
		const environment: Record<string, string | undefined> = FEDERATION_ENVIRONMENT();
		const federation = fakeFederation(["access-one", "access-two"]);
		const reader = fakeReader("stored", FEDERATION_VALUES);
		await ensureFreshOpenAiApiKey(environment, reader, 0, federation.dependencies);
		await ensureFreshOpenAiApiKey(environment, reader, 149 * 1000, federation.dependencies);
		expect(environment.OPENAI_API_KEY).toBe("access-one");
		await ensureFreshOpenAiApiKey(environment, reader, 150 * 1000, federation.dependencies);
		expect(environment.OPENAI_API_KEY).toBe("access-two");
	});

	it("uses the stored key while the federation parameters are not set yet", async () => {
		const environment: Record<string, string | undefined> = FEDERATION_ENVIRONMENT();
		const federation = fakeFederation(["never"]);
		await refreshOpenAiApiKey(environment, fakeReader("stored"), 0, federation.dependencies);
		expect(environment.OPENAI_API_KEY).toBe("stored");
		expect(federation.requests).toEqual([]);
	});

	it("fails when OpenAI refuses the exchange and nothing was held", async () => {
		const environment: Record<string, string | undefined> = FEDERATION_ENVIRONMENT();
		const refusing = () => ({ subjectToken: async () => "s", fetch: (async () => new Response("{}", { status: 403 })) as unknown as typeof fetch });
		await expect(refreshOpenAiApiKey(environment, fakeReader("stored", FEDERATION_VALUES), 0, refusing)).rejects.toThrow("answered 403");
	});

	it("never holds a token longer than the identity token it came from, whatever OpenAI announces", async () => {
		const environment: Record<string, string | undefined> = FEDERATION_ENVIRONMENT();
		const federation = fakeFederation(["access-one", "access-two"], 86400);
		const reader = fakeReader("stored", FEDERATION_VALUES);
		await ensureFreshOpenAiApiKey(environment, reader, 0, federation.dependencies);
		await ensureFreshOpenAiApiKey(environment, reader, 150 * 1000, federation.dependencies);
		expect(environment.OPENAI_API_KEY).toBe("access-two");
	});

	it("keeps the held token when a renewal is refused", async () => {
		const environment: Record<string, string | undefined> = FEDERATION_ENVIRONMENT();
		const reader = fakeReader("stored", FEDERATION_VALUES);
		await ensureFreshOpenAiApiKey(environment, reader, 0, fakeFederation(["access-one"]).dependencies);
		const refusing = () => ({ subjectToken: async () => "s", fetch: (async () => new Response("{}", { status: 500 })) as unknown as typeof fetch });
		await ensureFreshOpenAiApiKey(environment, reader, 150 * 1000, refusing);
		expect(environment.OPENAI_API_KEY).toBe("access-one");
	});

	it("fails clearly when the answer is not JSON", async () => {
		const environment: Record<string, string | undefined> = FEDERATION_ENVIRONMENT();
		const notJson = () => ({ subjectToken: async () => "s", fetch: (async () => new Response("<html>", { status: 200 })) as unknown as typeof fetch });
		await expect(refreshOpenAiApiKey(environment, fakeReader("stored", FEDERATION_VALUES), 0, notJson)).rejects.toThrow("not JSON");
	});

	it("goes back to the stored key at the next renewal when a federation parameter is blanked", async () => {
		const environment: Record<string, string | undefined> = FEDERATION_ENVIRONMENT();
		await ensureFreshOpenAiApiKey(environment, fakeReader("stored", FEDERATION_VALUES), 0, fakeFederation(["access-one"]).dependencies);
		await ensureFreshOpenAiApiKey(environment, fakeReader("stored"), 150 * 1000, fakeFederation(["never"]).dependencies);
		expect(environment.OPENAI_API_KEY).toBe("stored");
	});

	it("pauses after a failed renewal instead of trying again on every call", async () => {
		const environment: Record<string, string | undefined> = FEDERATION_ENVIRONMENT();
		const reader = fakeReader("stored", FEDERATION_VALUES);
		let attempts = 0;
		const refusing = () => ({
			subjectToken: async () => "s",
			fetch: (async () => {
				attempts += 1;
				return new Response("{}", { status: 500 });
			}) as unknown as typeof fetch,
		});
		for (let call = 0; call < 20; call += 1) {
			await ensureFreshOpenAiApiKey(environment, reader, call * 100, refusing).catch(() => undefined);
		}
		expect(attempts).toBe(1);
		await ensureFreshOpenAiApiKey(environment, reader, 30_000, refusing).catch(() => undefined);
		expect(attempts).toBe(2);
	});

	it("shares one renewal between simultaneous calls", async () => {
		const environment: Record<string, string | undefined> = FEDERATION_ENVIRONMENT();
		const reader = fakeReader("stored", FEDERATION_VALUES);
		const federation = fakeFederation(["access-one"]);
		await Promise.all([1, 2, 3].map(() => ensureFreshOpenAiApiKey(environment, reader, 0, federation.dependencies)));
		expect(federation.requests.length).toBe(1);
	});
});
