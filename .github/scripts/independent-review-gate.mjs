import { readFileSync } from "node:fs";

const WRITE_LEVEL_PERMISSIONS = new Set(["admin", "maintain", "write"]);
const VERDICT_PREFIX = "Independent review: pass ";

export function parsePathPatterns(pathListText) {
	return pathListText
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => line !== "" && !line.startsWith("#"));
}

function patternToRegularExpression(pattern) {
	let source = "";
	for (let index = 0; index < pattern.length; index += 1) {
		const character = pattern[index];
		if (character === "*" && pattern[index + 1] === "*") {
			source += ".*";
			index += 1;
		} else if (character === "*") {
			source += "[^/]*";
		} else {
			source += character.replace(/[.+^${}()|[\]\\?]/g, "\\$&");
		}
	}
	return new RegExp(`^${source}$`);
}

export function filesMatchingRiskyPaths(changedFiles, pathPatterns) {
	const expressions = pathPatterns.map(patternToRegularExpression);
	return changedFiles.filter((file) => expressions.some((expression) => expression.test(file)));
}

function commentNamesHeadCommit(comment, headCommit, trustedLogins) {
	if (!trustedLogins.has(comment.authorLogin)) return false;
	const firstLine = (comment.body ?? "").split("\n")[0].trim();
	return firstLine === `${VERDICT_PREFIX}${headCommit}`;
}

export function evaluateIndependentReviewGate({ changedFiles, headCommit, comments, pathPatterns, trustedLogins }) {
	const riskyFiles = filesMatchingRiskyPaths(changedFiles, pathPatterns);
	if (riskyFiles.length === 0) {
		return { passes: true, message: "No changed file is on the independent review list." };
	}
	if (comments.some((comment) => commentNamesHeadCommit(comment, headCommit, new Set(trustedLogins)))) {
		return { passes: true, message: `Independent review found for ${headCommit}.` };
	}
	return {
		passes: false,
		message: [
			"This pull request changes files that need an independent review of the exact head commit:",
			...riskyFiles.map((file) => `  - ${file}`),
			"",
			`Ask the coordinator for a reviewer thread (see docs/INDEPENDENT_REVIEW.md). It must comment, with the first line exactly:`,
			`${VERDICT_PREFIX}${headCommit}`,
			"A new push changes the head commit and needs a new review. The author must not write this comment. Only people with write access to the repository, or listed in .github/independent-reviewer-logins.txt, count.",
		].join("\n"),
	};
}

async function fetchEveryPage(urlWithoutPage, token) {
	const items = [];
	for (let page = 1; ; page += 1) {
		const response = await fetch(`${urlWithoutPage}${urlWithoutPage.includes("?") ? "&" : "?"}per_page=100&page=${page}`, {
			headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
		});
		if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${urlWithoutPage}`);
		const batch = await response.json();
		items.push(...batch);
		if (batch.length < 100) return items;
	}
}

function firstLineOf(body) {
	return (body ?? "").split("\n")[0].trim();
}

async function loginHasWriteAccess(apiBase, login, token) {
	const response = await fetch(`${apiBase}/collaborators/${encodeURIComponent(login)}/permission`, {
		headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
	});
	if (!response.ok) return false;
	return WRITE_LEVEL_PERMISSIONS.has((await response.json()).permission);
}

async function runAgainstGitHub() {
	const { GITHUB_TOKEN, REPOSITORY, PULL_REQUEST_NUMBER, HEAD_COMMIT, PATH_LIST_FILE, REVIEWER_LOGINS_FILE } = process.env;
	const apiBase = `https://api.github.com/repos/${REPOSITORY}`;
	const files = await fetchEveryPage(`${apiBase}/pulls/${PULL_REQUEST_NUMBER}/files`, GITHUB_TOKEN);
	const comments = await fetchEveryPage(`${apiBase}/issues/${PULL_REQUEST_NUMBER}/comments`, GITHUB_TOKEN);
	const changedFiles = files.flatMap((file) => (file.previous_filename ? [file.filename, file.previous_filename] : [file.filename]));
	const listedLogins = parsePathPatterns(readFileSync(REVIEWER_LOGINS_FILE, "utf8"));
	const verdictLogins = [...new Set(comments.filter((comment) => firstLineOf(comment.body).startsWith(VERDICT_PREFIX)).map((comment) => comment.user.login))];
	const trustedLogins = [];
	for (const login of verdictLogins) {
		const hasWriteAccess = await loginHasWriteAccess(apiBase, login, GITHUB_TOKEN);
		console.log(`${login}: write access ${hasWriteAccess}, listed ${listedLogins.includes(login)}`);
		if (hasWriteAccess || listedLogins.includes(login)) trustedLogins.push(login);
	}
	const result = evaluateIndependentReviewGate({
		changedFiles,
		headCommit: HEAD_COMMIT,
		comments: comments.map((comment) => ({ body: comment.body, authorLogin: comment.user.login })),
		pathPatterns: parsePathPatterns(readFileSync(PATH_LIST_FILE, "utf8")),
		trustedLogins,
	});
	console.log(result.message);
	if (!result.passes) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
	await runAgainstGitHub();
}
