export type FeatureWeights = Record<string, number>;

export function featurePathsOfShard(
	allFeaturePaths: string[],
	shardNumber: number,
	shardCount: number,
	weightsByFeaturePath: FeatureWeights,
): string[] {
	if (!Number.isInteger(shardCount) || shardCount < 1) throw new Error(`Shard count must be a positive integer, got ${shardCount}.`);
	if (!Number.isInteger(shardNumber) || shardNumber < 1 || shardNumber > shardCount) {
		throw new Error(`Shard number must be between 1 and ${shardCount}, got ${shardNumber}.`);
	}
	const knownWeights = Object.values(weightsByFeaturePath).filter((weight) => weight > 0);
	const fallbackWeight = knownWeights.length === 0 ? 1 : knownWeights.reduce((sum, weight) => sum + weight, 0) / knownWeights.length;
	const heaviestFirst = allFeaturePaths
		.map((featurePath, position) => ({ featurePath, position, weight: weightsByFeaturePath[featurePath] ?? fallbackWeight }))
		.sort((left, right) => right.weight - left.weight || left.position - right.position);
	const shardLoads = Array.from({ length: shardCount }, () => 0);
	const shardMembers: Array<Array<{ featurePath: string; position: number }>> = Array.from({ length: shardCount }, () => []);
	for (const feature of heaviestFirst) {
		let lightestShard = 0;
		for (let shard = 1; shard < shardCount; shard += 1) {
			if (shardLoads[shard]! < shardLoads[lightestShard]!) lightestShard = shard;
		}
		shardLoads[lightestShard]! += feature.weight;
		shardMembers[lightestShard]!.push(feature);
	}
	return shardMembers[shardNumber - 1]!.sort((left, right) => left.position - right.position).map((member) => member.featurePath);
}
