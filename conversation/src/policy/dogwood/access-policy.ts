import type { Principal } from "../../auth/principal.ts";
import type { Channel } from "../../domain/channels.ts";
import { loadDogwoodModule } from "./dogwood-module.ts";
import { recordOperatorPolicyUnavailableMetric } from "../../turn/turn-outcome-metric.ts";

/** The actions the access policy decides, all on a channel. */
export type ChannelAccessAction = "read_channel" | "post_channel" | "add_channel_person";

/**
 * The access policy: who may touch a channel. Entities are built from the stored records of the decision, so there is no
 * second copy of membership to keep right. The last rule is the tenant boundary, a forbid that no permit can override.
 */
export const ACCESS_POLICY_SOURCE = `
@id("participants_read_and_post")
permit (principal, action in [Chatticus::Action::"read_channel", Chatticus::Action::"post_channel"], resource)
when { principal in resource };

@id("owners_and_participants_add_people")
permit (principal, action == Chatticus::Action::"add_channel_person", resource)
when { principal.role == "owner" || principal in resource };

@id("never_cross_an_organization")
forbid (principal, action, resource)
unless { principal.organization == resource.organization };
`;

const ACCESS_ACTION_SCHEMA = `namespace Chatticus {
  entity Channel { organization: String };
  entity Actor in [Channel] { kind: String, organization: String, role: String };
  action "read_channel" appliesTo { principal: [Actor], resource: [Channel], context: {} };
  action "post_channel" appliesTo { principal: [Actor], resource: [Channel], context: {} };
  action "add_channel_person" appliesTo { principal: [Actor], resource: [Channel], context: {} };
}`;

const RULE_IDENTIFIERS = [...ACCESS_POLICY_SOURCE.matchAll(/@id\("([^"]+)"\)/g)].map((match) => match[1] as string);

/** Decisions after which the authorizer drops its history, which grows with every decision and is never read for access. */
const DECISIONS_BEFORE_HISTORY_RESET = 1000;

/** The answer of the access policy for one question. */
export type AccessVerdict = { readonly allowed: true } | { readonly allowed: false; readonly decidingRules: readonly string[]; readonly unavailable: boolean };

type LiveAuthorizer = InstanceType<ReturnType<typeof loadDogwoodModule>["DogwoodAuthorizer"]>;

let sharedAuthorizer: LiveAuthorizer | null = null;
let lastTimestampSeconds = 0;

function authorizerForAccess(): LiveAuthorizer {
	if (sharedAuthorizer !== null && sharedAuthorizer.decisionCount >= DECISIONS_BEFORE_HISTORY_RESET) {
		sharedAuthorizer.free();
		sharedAuthorizer = null;
	}
	sharedAuthorizer ??= new (loadDogwoodModule().DogwoodAuthorizer)(ACCESS_POLICY_SOURCE, ACCESS_ACTION_SCHEMA);
	return sharedAuthorizer;
}

/** Who asks: a person, a bot or an external sender, in an organization. */
export type AccessActor = {
	readonly kind: "human" | "bot" | "external";
	readonly id: string;
	readonly organization: string;
	readonly role: string;
};

/** The actor a signed-in caller is, or null when the caller has no user. */
export const actorOfPrincipal = (principal: Principal): AccessActor | null =>
	principal.userId === null ? null : { kind: "human", id: principal.userId, organization: principal.tenantId, role: principal.role ?? "none" };

/**
 * Decide whether an actor may take an action on a channel, from the channel as the store holds it. Anything that stops
 * the policy from deciding is a denial marked unavailable, never an allowance.
 *
 * @param actor Who asks.
 * @param channel The channel as stored.
 * @param action What the actor wants to do.
 * @param now The time of the decision.
 * @returns The verdict.
 */
export function decideActorChannelAccess(actor: AccessActor, channel: Channel, action: ChannelAccessAction, now: Date = new Date()): AccessVerdict {
	try {
		const channelEntity = { type: "Chatticus::Channel", id: channel.channelId };
		const takesPart = channel.participants.some((participant) => participant.kind === actor.kind && participant.actorId === actor.id);
		const actorEntity = {
			type: "Chatticus::Actor",
			id: `${actor.kind}:${actor.id}`,
			attrs: { kind: actor.kind, organization: actor.organization, role: actor.role },
			parents: takesPart ? [channelEntity] : [],
		};
		const timestampSeconds = Math.max(Math.floor(now.getTime() / 1000), lastTimestampSeconds);
		lastTimestampSeconds = timestampSeconds;
		const decision = authorizerForAccess().isAuthorized({
			action: `Chatticus::Action::${action}`,
			kind: "request",
			timestamp: timestampSeconds,
			principal: { type: actorEntity.type, id: actorEntity.id },
			resource: channelEntity,
			logged: {},
			context: {},
			entities: [actorEntity, { ...channelEntity, attrs: { organization: channel.tenantId } }],
		});
		if (decision?.allowed === true) return { allowed: true };
		return {
			allowed: false,
			decidingRules: (decision?.determining_rules ?? []).flatMap((index) => RULE_IDENTIFIERS[index] ?? []),
			unavailable: decision === undefined || decision.errors.length > 0,
		};
	} catch (error) {
		console.error(JSON.stringify({ event: "access_policy_error", error: String(error) }));
		recordOperatorPolicyUnavailableMetric();
		return { allowed: false, decidingRules: [], unavailable: true };
	}
}

/** Decide whether the signed-in caller may take an action on a channel. A caller with no user is denied. */
export function decideChannelAccess(principal: Principal, channel: Channel, action: ChannelAccessAction, now: Date = new Date()): AccessVerdict {
	const actor = actorOfPrincipal(principal);
	if (actor === null) return { allowed: false, decidingRules: [], unavailable: false };
	return decideActorChannelAccess(actor, channel, action, now);
}
