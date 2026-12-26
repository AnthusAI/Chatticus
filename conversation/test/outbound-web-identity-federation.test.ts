import { PutParameterCommand } from "@aws-sdk/client-ssm";
import { EnableOutboundWebIdentityFederationCommand, GetOutboundWebIdentityFederationInfoCommand } from "@aws-sdk/client-iam";
import { describe, expect, it } from "vitest";
import { createOutboundFederationHandler } from "../src/lambdas/outbound-web-identity-federation.ts";

function fakes(initiallyEnabled: boolean) {
	let enabled = initiallyEnabled;
	const sent: string[] = [];
	const written: Record<string, string> = {};
	return {
		sent,
		written,
		iam: {
			send: (async (command: unknown) => {
				if (command instanceof GetOutboundWebIdentityFederationInfoCommand) {
					sent.push("get");
					return { JwtVendingEnabled: enabled, IssuerIdentifier: "https://issuer.example" };
				}
				if (command instanceof EnableOutboundWebIdentityFederationCommand) {
					sent.push("enable");
					enabled = true;
					return { IssuerIdentifier: "https://issuer.example" };
				}
				throw new Error("unexpected command");
			}) as never,
		},
		ssm: {
			send: (async (command: unknown) => {
				const put = command as PutParameterCommand;
				written[put.input.Name!] = put.input.Value!;
				return {};
			}) as never,
		},
	};
}

const CREATE = { RequestType: "Create" as const, ResourceProperties: { IssuerParameterName: "/p" } };

describe("outbound web identity federation handler", () => {
	it("enables federation when it is off and records the issuer", async () => {
		const fake = fakes(false);
		const result = await createOutboundFederationHandler(fake.iam, fake.ssm)(CREATE);
		expect(fake.sent).toEqual(["get", "enable"]);
		expect(fake.written["/p"]).toBe("https://issuer.example");
		expect(result.Data?.IssuerIdentifier).toBe("https://issuer.example");
	});

	it("leaves an enabled account alone", async () => {
		const fake = fakes(true);
		await createOutboundFederationHandler(fake.iam, fake.ssm)(CREATE);
		expect(fake.sent).toEqual(["get"]);
	});

	it("never switches federation off when the resource is deleted", async () => {
		const fake = fakes(true);
		await createOutboundFederationHandler(fake.iam, fake.ssm)({ ...CREATE, RequestType: "Delete" });
		expect(fake.sent).toEqual([]);
	});
});
