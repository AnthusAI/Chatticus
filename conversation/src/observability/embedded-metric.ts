const CLOUDWATCH_NAMESPACE_PREFIX = "Chatticus";

export type EmbeddedMetricProperties = Readonly<Record<string, string | number | boolean>>;

export type EmbeddedMetricRequest = {
	readonly metricName: string;
	readonly metricValue: number;
	readonly metricUnit: "Count" | "None";
	readonly dimensions?: Readonly<Record<string, string>>;
	readonly properties?: EmbeddedMetricProperties;
};

export function metricNamespaceOfCurrentEnvironment(): string {
	return `${CLOUDWATCH_NAMESPACE_PREFIX}/${process.env.CHATTICUS_ENVIRONMENT || "local"}`;
}

/**
 * Write one CloudWatch embedded metric format line to standard output. Lambda ships it to CloudWatch Logs, which
 * extracts the metric without any API call or permission from the function. A failure to write is swallowed because
 * observability must never fail a turn.
 */
export function writeEmbeddedMetric(request: EmbeddedMetricRequest): void {
	const dimensions = request.dimensions ?? {};
	try {
		console.log(
			JSON.stringify({
				_aws: {
					Timestamp: Date.now(),
					CloudWatchMetrics: [
						{
							Namespace: metricNamespaceOfCurrentEnvironment(),
							Dimensions: [Object.keys(dimensions)],
							Metrics: [{ Name: request.metricName, Unit: request.metricUnit }],
						},
					],
				},
				...dimensions,
				...(request.properties ?? {}),
				[request.metricName]: request.metricValue,
			}),
		);
	} catch {
		return;
	}
}
