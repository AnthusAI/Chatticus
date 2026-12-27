import { describe, expect, it } from "vitest";
import { approvalRequiredReason, decideModelToolCall, evaluateModelToolRequest, requestedCapabilityForModelTool } from "../src/pi/gate.ts";
import { MemberStanding } from "../src/policy/authorization-ceiling.ts";
import { householdConversationGrant, parseGrantTable } from "../src/policy/capability-policy.ts";
import { decodeGrant, encodeGrant, encodeGrantText } from "../src/store/codecs/grant.ts";

const gateFor = (grant = householdConversationGrant()) => ({
	now: () => new Date("2026-10-05T00:00:00Z"),
	readGrant: async () => grant,
	resolveStanding: async () => MemberStanding.owner(),
});

describe("requestedCapabilityForModelTool", () => {
	it("maps a terminal call without a working directory to /workspace", () => {
		expect(requestedCapabilityForModelTool("run_terminal", { command: "ls" }).filePath).toBe("/workspace");
	});

	it("maps an edit to the path it changes, as a write does", () => {
		expect(requestedCapabilityForModelTool("edit_workspace", { path: "/workspace/a.txt" }).filePath).toBe("/workspace/a.txt");
	});

	it("maps browse to an origin fetch of the url", () => {
		const request = requestedCapabilityForModelTool("browse", { url: "https://docs.example.com/a" });
		expect(request.origin).toBe("https://docs.example.com/a");
		expect(request.egressClass).toBe("approved_origin_fetch");
	});

	it("maps an unknown tool to a request for the tool alone", () => {
		expect(requestedCapabilityForModelTool("anything_else", { a: "b" }).tool).toBe("anything_else");
	});
});

describe("evaluateModelToolRequest", () => {
	it("allows a workspace read under the conversation grant", async () => {
		expect(await evaluateModelToolRequest(gateFor(), "read_workspace", { path: "/workspace/a.txt" })).toEqual({ allowed: true });
	});

	it("denies a tool the grant does not name", async () => {
		const verdict = await evaluateModelToolRequest(gateFor(), "purchase", { item: "x", origin: "https://shop.example.com" });
		expect(verdict).toEqual({ allowed: false, reason: 'tool "purchase" is not granted' });
	});

	it("allows a workspace edit and a terminal under the conversation grant, and denies an edit outside /workspace", async () => {
		expect(await evaluateModelToolRequest(gateFor(), "edit_workspace", { path: "/workspace/a.txt" })).toEqual({ allowed: true });
		expect(await evaluateModelToolRequest(gateFor(), "run_terminal", { command: "ls" })).toEqual({ allowed: true });
		const verdict = await evaluateModelToolRequest(gateFor(), "edit_workspace", { path: "/etc/passwd" });
		expect(verdict.allowed).toBe(false);
	});

	it("denies every tool when the turn carries no grant", async () => {
		const gate = { ...gateFor(), readGrant: async () => null };
		expect(await evaluateModelToolRequest(gate, "read_workspace", { path: "/workspace/a.txt" })).toEqual({
			allowed: false,
			reason: "no task grant",
		});
	});

	it("asks for approval of a granted consequential tool", async () => {
		const grant = parseGrantTable({
			tools: "send",
			recipients: "alex@example.com",
			egress_classes: "structured_send",
		});
		expect(await evaluateModelToolRequest(gateFor(grant), "send", { recipient: "alex@example.com", body: "hi" })).toEqual({
			allowed: false,
			reason: approvalRequiredReason("send"),
		});
	});
});

describe("turn grant item", () => {
	it("stores compact JSON with sorted keys, as Python did", () => {
		expect(encodeGrantText(householdConversationGrant())).toBe(
			'{"egress_classes":["approved_origin_fetch"],"file_scopes":["/workspace"],"ingest_classes":[],"origins":[],"recipients":[],"tools":["edit_workspace","read_workspace","run_terminal","write_workspace"]}',
		);
	});

	it("round-trips through its item", () => {
		const item = encodeGrant("anthus", "turn-1", householdConversationGrant());
		expect(item.pk).toEqual({ S: "anthus#turn#turn-1" });
		expect(item.sk).toEqual({ S: "grant" });
		expect(encodeGrantText(decodeGrant(item))).toBe(encodeGrantText(householdConversationGrant()));
	});
});

describe("decideModelToolCall", () => {
	const askedAbout: string[] = [];
	const operatorPolicy = {
		decide: async (toolName: string) => {
			askedAbout.push(toolName);
			return toolName === "task" ? ({ allowed: false, reason: "operator said no", ruleIdentifiers: ["r"] } as const) : ({ allowed: true } as const);
		},
	};
	const withoutAnyGrant = { ...gateFor(), readGrant: async () => null };

	it("asks the operator policy about a tool that needs no grant, and honours its refusal", async () => {
		askedAbout.length = 0;
		expect(await decideModelToolCall(withoutAnyGrant, operatorPolicy, "task", { action: "get" })).toMatchObject({ allowed: false, reason: "operator said no" });
		expect(askedAbout).toEqual(["task"]);
	});

	it("does not ask the operator policy when the turn's authority already refuses the call", async () => {
		askedAbout.length = 0;
		const verdict = await decideModelToolCall(withoutAnyGrant, operatorPolicy, "run_terminal", { command: "ls" });
		expect(verdict.allowed).toBe(false);
		expect(askedAbout).toEqual([]);
	});
});
