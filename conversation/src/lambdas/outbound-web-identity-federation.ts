import { EnableOutboundWebIdentityFederationCommand, GetOutboundWebIdentityFederationInfoCommand, IAMClient } from "@aws-sdk/client-iam";
import { PutParameterCommand, SSMClient } from "@aws-sdk/client-ssm";

export type OutboundFederationProperties = {
	readonly IssuerParameterName: string;
};

export type OutboundFederationEvent = {
	readonly RequestType: "Create" | "Update" | "Delete";
	readonly PhysicalResourceId?: string;
	readonly ResourceProperties: OutboundFederationProperties;
};

export type OutboundFederationResult = {
	readonly PhysicalResourceId: string;
	readonly Data?: { readonly IssuerIdentifier: string };
};

export type OutboundFederationIdentityService = Pick<IAMClient, "send">;
export type OutboundFederationParameterWriter = Pick<SSMClient, "send">;

const PHYSICAL_RESOURCE_ID = "outbound-web-identity-federation";

function isNamed(error: unknown, name: string): boolean {
	return error instanceof Error && error.name === name;
}

async function currentIssuer(iam: OutboundFederationIdentityService): Promise<string | null> {
	try {
		const info = await iam.send(new GetOutboundWebIdentityFederationInfoCommand({}));
		return info.JwtVendingEnabled === true && info.IssuerIdentifier ? info.IssuerIdentifier : null;
	} catch (error) {
		if (isNamed(error, "FeatureDisabledException")) return null;
		throw error;
	}
}

async function enableAndReadIssuer(iam: OutboundFederationIdentityService): Promise<string | null> {
	try {
		const enabled = await iam.send(new EnableOutboundWebIdentityFederationCommand({}));
		return enabled.IssuerIdentifier ?? (await currentIssuer(iam));
	} catch (error) {
		if (isNamed(error, "FeatureEnabledException")) return currentIssuer(iam);
		throw error;
	}
}

/**
 * The onEvent handler of the outbound web identity federation custom resource. Create and Update make sure the account
 * has outbound identity federation switched on, which is account wide and idempotent, and store the account's issuer URL in
 * an SSM String parameter for the OpenAI provisioning script. Delete does nothing: the setting is shared by every
 * environment in the account and is never switched off by removing one stack.
 */
export function createOutboundFederationHandler(
	iam: OutboundFederationIdentityService,
	ssm: OutboundFederationParameterWriter,
): (event: OutboundFederationEvent) => Promise<OutboundFederationResult> {
	return async (event) => {
		if (event.RequestType === "Delete") return { PhysicalResourceId: event.PhysicalResourceId ?? PHYSICAL_RESOURCE_ID };
		let issuer = await currentIssuer(iam);
		if (issuer === null) issuer = await enableAndReadIssuer(iam);
		if (issuer === null) throw new Error("Outbound web identity federation is not enabled and no issuer was returned.");
		await ssm.send(
			new PutParameterCommand({ Name: event.ResourceProperties.IssuerParameterName, Value: issuer, Type: "String", Overwrite: true }),
		);
		return { PhysicalResourceId: PHYSICAL_RESOURCE_ID, Data: { IssuerIdentifier: issuer } };
	};
}

export const handler = createOutboundFederationHandler(new IAMClient({}), new SSMClient({}));
