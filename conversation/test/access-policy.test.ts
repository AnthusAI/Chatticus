import { describe, expect, it } from "vitest";
import type { Principal } from "../src/auth/principal.ts";
import type { Channel } from "../src/domain/channels.ts";
import { ACCESS_POLICY_SOURCE, decideChannelAccess } from "../src/policy/dogwood/access-policy.ts";

const channel: Channel = {
	channelId: "general",
	tenantId: "anthus",
	kind: "named",
	name: "General",
	participants: [
		{ kind: "human", actorId: "ryan" },
		{ kind: "bot", actorId: "ada" },
	],
	nextSeq: 1,
};

const principalOf = (userId: string | null, role: "owner" | "member", tenantId = "anthus"): Principal => ({
	kind: "user",
	tenantId,
	userId,
	workerId: null,
	organizationStatus: "enabled",
	role,
});

describe("the access policy", () => {
	it("is a valid policy for its schema", () => {
		expect(ACCESS_POLICY_SOURCE).toContain("never_cross_an_organization");
		expect(decideChannelAccess(principalOf("ryan", "member"), channel, "read_channel")).toEqual({ allowed: true });
	});

	it("keeps deciding past the point where it drops its history", () => {
		for (let attempt = 0; attempt < 1100; attempt += 1) decideChannelAccess(principalOf("ryan", "member"), channel, "read_channel");
		expect(decideChannelAccess(principalOf("ryan", "member"), channel, "read_channel")).toEqual({ allowed: true });
	});
});
