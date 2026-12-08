import type { MessagingStore } from "../../store/messaging-store.ts";
import type { OperatorFacts } from "./tool-action-schema.ts";

/** The role recorded when the turn has no prompt author or the author is no longer a member. */
export const NO_MEMBERSHIP_ROLE = "none";

/**
 * Resolve who a turn acts for from the stored membership of the person whose message started it. It reads the record
 * again on every call, so a member removed while a turn runs loses their role at the next tool call.
 *
 * @param memberships Where memberships are read.
 * @param turn The turn, its organization, bot, channel and prompt author.
 * @returns A function that gives the facts as they are now.
 */
export function operatorFactsResolver(
	memberships: Pick<MessagingStore, "getMembership">,
	turn: { readonly tenantId: string; readonly turnId: string; readonly botId: string; readonly channelId: string; readonly promptAuthorId: string | null },
): () => Promise<OperatorFacts> {
	return async () => {
		const membership = turn.promptAuthorId === null ? null : await memberships.getMembership(turn.tenantId, turn.promptAuthorId);
		return {
			actingUser: turn.promptAuthorId ?? "",
			organization: turn.tenantId,
			role: membership?.role ?? NO_MEMBERSHIP_ROLE,
			bot: turn.botId,
			channel: turn.channelId,
			turn: turn.turnId,
		};
	};
}
