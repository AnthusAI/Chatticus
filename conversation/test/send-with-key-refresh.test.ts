import { describe, expect, it } from "vitest";
import { sendWithKeyRefresh } from "../src/gateway/send-with-key-refresh.ts";

function sender(statuses: number[]) {
	let calls = 0;
	return {
		calls: () => calls,
		send: async () => new Response("", { status: statuses[calls++] ?? 200 }),
	};
}

describe("sendWithKeyRefresh", () => {
	it("returns the first answer when the key is accepted", async () => {
		const fake = sender([200]);
		const response = await sendWithKeyRefresh(fake.send, async () => true);
		expect(response.status).toBe(200);
		expect(fake.calls()).toBe(1);
	});

	it("sends again once with a re-read key after a rejection", async () => {
		const fake = sender([401, 200]);
		const response = await sendWithKeyRefresh(fake.send, async () => true);
		expect(response.status).toBe(200);
		expect(fake.calls()).toBe(2);
	});

	it("does not send again when the re-read key is the same", async () => {
		const fake = sender([403, 200]);
		const response = await sendWithKeyRefresh(fake.send, async () => false);
		expect(response.status).toBe(403);
		expect(fake.calls()).toBe(1);
	});

	it("sends at most twice when the new key is rejected too", async () => {
		const fake = sender([401, 401, 200]);
		const response = await sendWithKeyRefresh(fake.send, async () => true);
		expect(response.status).toBe(401);
		expect(fake.calls()).toBe(2);
	});
});
