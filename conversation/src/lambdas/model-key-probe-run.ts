import { formatLogLine } from "../observability/log-line.ts";
import { writeEmbeddedMetric } from "../observability/embedded-metric.ts";

export const MODEL_KEY_PROBE_METRIC_NAME = "ModelKeyProbeSucceeded";

export type ModelProviderAnswer = { readonly status: number; readonly errorCode: string | null };

export type ModelKeyProbeDependencies = {
	readonly readCurrentKey: () => Promise<string>;
	readonly askProviderToListModels: (apiKey: string) => Promise<ModelProviderAnswer>;
};

function recordProbeResult(succeeded: boolean): void {
	writeEmbeddedMetric({ metricName: MODEL_KEY_PROBE_METRIC_NAME, metricValue: succeeded ? 1 : 0, metricUnit: "None" });
}

/**
 * Check that the model credential this environment uses still works (a federated access token, or the stored key), using the free model listing call so no tokens are
 * spent. The key is read again on every run, so a replaced key is noticed at the next run. Nothing that could contain
 * the key is logged: only the HTTP status and the provider's error code.
 */
export async function runModelKeyProbe(dependencies: ModelKeyProbeDependencies): Promise<boolean> {
	try {
		const apiKey = await dependencies.readCurrentKey();
		const answer = await dependencies.askProviderToListModels(apiKey);
		const succeeded = answer.status >= 200 && answer.status < 300;
		console.info(formatLogLine("model_key_probe", { succeeded, http_status: answer.status, error_code: answer.errorCode }));
		recordProbeResult(succeeded);
		return succeeded;
	} catch (error) {
		console.info(formatLogLine("model_key_probe", { succeeded: false, failure: error instanceof Error ? error.name : "unknown" }));
		recordProbeResult(false);
		return false;
	}
}
