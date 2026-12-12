import type { GetParameterCommand } from "@aws-sdk/client-ssm";
import { describe, expect, it } from "vitest";
import { ensureFreshOpenAiApiKey, OPENAI_API_KEY_MAXIMUM_AGE_MILLISECONDS, refreshOpenAiApiKey } from "../src/lambdas/openai-key.ts";

function fakeReader(initialValue: string | undefined) {
	const names: string[] = [];
	const state = { value: initialValue, failing: false };
	return {
		names,
		state,
		async send(command: GetParameterCommand) {
			names.push(command.input.Name ?? "");
			if (state.failing) throw new Error("ssm unavailable");
			return { Parameter: state.value === undefined ? undefined : { Value: state.value } };
		},
	};
}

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
