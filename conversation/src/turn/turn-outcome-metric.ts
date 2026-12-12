import { writeEmbeddedMetric } from "../observability/embedded-metric.ts";
import { ACCESS_DENIED_REASON, MODEL_SPEND_CEILING_REASON, REJECTED_KEY_REASON } from "./classify-errors.ts";

export type TurnFailureClass = "provider_authentication" | "provider_other" | "deadline" | "policy_unavailable" | "other";

const MODEL_CALL_DEADLINE_REASON_PREFIX = "The model provider did not answer in time";
const NO_PROGRESS_REASON_PREFIX = "The turn handed itself on without making progress";
const PROVIDER_REASON_PREFIX = "The model provider";
const OUT_OF_QUOTA_REASON_PREFIX = "The model provider refused the request";

/** Sort the member-readable reason of a failed turn into the small closed set of classes the alarms use. */
export function failureClassOfReason(reason: string): TurnFailureClass {
	if (reason === REJECTED_KEY_REASON || reason === ACCESS_DENIED_REASON) return "provider_authentication";
	if (reason === MODEL_SPEND_CEILING_REASON) return "other";
	if (reason.startsWith(MODEL_CALL_DEADLINE_REASON_PREFIX) || reason.startsWith(NO_PROGRESS_REASON_PREFIX)) return "deadline";
	if (reason.startsWith(OUT_OF_QUOTA_REASON_PREFIX) || reason.startsWith(PROVIDER_REASON_PREFIX)) return "provider_other";
	return "other";
}

export function recordTurnCompletedMetric(turnIdentifier: string): void {
	writeEmbeddedMetric({ metricName: "TurnsCompleted", metricValue: 1, metricUnit: "Count", properties: { turn_id: turnIdentifier } });
}

export function recordTurnFailedMetric(turnIdentifier: string, reason: string): void {
	writeEmbeddedMetric({
		metricName: "TurnsFailed",
		metricValue: 1,
		metricUnit: "Count",
		dimensions: { FailureClass: failureClassOfReason(reason) },
		properties: { turn_id: turnIdentifier },
	});
}

export function recordOperatorPolicyUnavailableMetric(): void {
	writeEmbeddedMetric({ metricName: "OperatorPolicyUnavailable", metricValue: 1, metricUnit: "Count" });
}
