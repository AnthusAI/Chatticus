export type GateComment = { body: string; authorAssociation: string };
export type GateResult = { passes: boolean; message: string };
export function parsePathPatterns(pathListText: string): string[];
export function filesMatchingRiskyPaths(changedFiles: string[], pathPatterns: string[]): string[];
export function evaluateIndependentReviewGate(input: {
	changedFiles: string[];
	headCommit: string;
	comments: GateComment[];
	pathPatterns: string[];
}): GateResult;
