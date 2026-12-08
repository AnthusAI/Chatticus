import { PrincipalHttpError, type Principal } from "../auth/principal.ts";
import type { Channel } from "../domain/channels.ts";
import { type ChannelAccessAction, decideChannelAccess } from "../policy/dogwood/access-policy.ts";
import type { MessagingStore } from "../store/messaging-store.ts";

/** Refuse a request that names an acting user other than the signed-in caller, whatever the caller's kind. */
export function assertActingUserId(principal: Principal, actingUserId: string): void {
	if (principal.userId === null || actingUserId !== principal.userId) {
		throw new PrincipalHttpError(403, "the acting user must be the signed-in user");
	}
}

/** Refuse a request that reads another user's records unless the caller owns the organization. */
export function assertMayReadUserRecords(principal: Principal, recordsOwnerUserId: string): void {
	if (principal.userId === recordsOwnerUserId || principal.role === "owner") {
		return;
	}
	throw new PrincipalHttpError(403, "only the user themselves or an organization owner may read this user's records");
}

/** Refuse a caller the access policy does not allow to take an action on the channel. */
export function assertAccessPolicyAllows(principal: Principal, channel: Channel, action: ChannelAccessAction): void {
	const verdict = decideChannelAccess(principal, channel, action);
	if (verdict.allowed) return;
	if (verdict.unavailable) throw new PrincipalHttpError(503, "authorization is unavailable; try again");
	throw new PrincipalHttpError(403, "the signed-in user is not a participant of this channel");
}

/**
 * Refuse a caller who is not a participant of the channel. A channel that does not exist passes here so the route's
 * own not-found answer stays unchanged.
 */
export async function assertCallerParticipatesInChannel(
	principal: Principal,
	tenantId: string,
	channelId: string,
	deps: { store: MessagingStore },
): Promise<void> {
	const channel = await deps.store.getChannel(tenantId, channelId);
	if (channel === null) {
		return;
	}
	assertAccessPolicyAllows(principal, channel, "read_channel");
}

/** Refuse a person who is neither an organization owner nor a human participant of the channel to add someone to it. */
export function assertMayAddChannelPerson(principal: Principal, channel: Channel): void {
	assertAccessPolicyAllows(principal, channel, "add_channel_person");
}

/** Refuse anyone but an organization owner, or the person themselves leaving, to remove a person from a channel. */
export function assertMayRemoveChannelPerson(principal: Principal, removedUserId: string): void {
	if (principal.role !== "owner" && principal.userId !== removedUserId) {
		throw new PrincipalHttpError(403, "only the person themselves or an organization owner may remove someone from a channel");
	}
}
