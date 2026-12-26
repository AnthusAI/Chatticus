/**
 * The Dogwood action schema of the agent's tools. Each tool is one action named as Tactus names tool actions, with the
 * short string arguments a rule may read. Arguments that carry user content (file text, message bodies, edited text) are
 * left out on purpose: policy history stores what a rule can read, and it must not hold what people wrote.
 */

/** The arguments of each tool that policy history keeps. A tool missing here is not decided by Dogwood and is denied. */
export const DOGWOOD_TOOL_INPUT_FIELDS: Readonly<Record<string, readonly { readonly name: string; readonly required: boolean }[]>> = {
	read_workspace: [{ name: "path", required: true }],
	write_workspace: [{ name: "path", required: true }],
	edit_workspace: [{ name: "path", required: true }],
	run_terminal: [
		{ name: "command", required: false },
		{ name: "cwd", required: false },
		{ name: "program", required: false },
	],
	browse: [{ name: "url", required: true }],
	request_computer_capability: [
		{ name: "capability", required: true },
		{ name: "url", required: false },
	],
	send: [{ name: "recipient", required: true }],
	task: [{ name: "action", required: true }],
	board: [{ name: "action", required: true }],
	purchase: [
		{ name: "item", required: true },
		{ name: "origin", required: false },
	],
};

/** Arguments a rule may read while a call is decided but that policy history never stores, because they hold what people typed. */
const ARGUMENTS_NEVER_STORED: Readonly<Record<string, readonly string[]>> = {
	run_terminal: ["command", "cwd"],
};

const KNOWN_PROGRAM_NAMES: ReadonlySet<string> = new Set([
	"awk", "bash", "cat", "cd", "chmod", "cp", "curl", "cut", "date", "diff", "echo", "env", "find", "git", "grep", "gzip", "head", "jq", "ls",
	"make", "mkdir", "mv", "node", "npm", "npx", "pip", "pip3", "pnpm", "python", "python3", "rm", "sed", "sh", "sort", "tail", "tar", "touch",
	"uniq", "unzip", "wc", "wget", "yarn", "zip",
]);

/** The name of the program a terminal command starts when it is a well-known one, otherwise "other". A name is never stored as typed, so a token in the first word cannot reach history. */
export function programNameOfCommand(command: string): string {
	const firstWord = command.trim().split(/\s+/)[0] ?? "";
	const baseName = firstWord.split("/").pop() ?? "";
	return KNOWN_PROGRAM_NAMES.has(baseName) ? baseName : "other";
}

/** The longest value of one argument that policy history keeps. */
export const MAXIMUM_LOGGED_ARGUMENT_CHARACTERS = 1000;

/** What the host knows about who a run acts for, given to rules as `context.operator`. Ids and enumerated values only. */
export type OperatorFacts = {
	readonly actingUser: string;
	readonly organization: string;
	readonly role: string;
	readonly bot: string;
	readonly channel: string;
	readonly turn: string;
};

/** The facts as the context record the rules read. */
export const operatorContextOf = (facts: OperatorFacts): Record<string, string> => ({
	acting_user: facts.actingUser,
	organization: facts.organization,
	role: facts.role,
	bot: facts.bot,
	channel: facts.channel,
	turn: facts.turn,
});

/** The Cedar namespace of the schema. */
export const POLICY_NAMESPACE = "Tactus";

/** The fully qualified action id of a tool call. */
export const actionIdentifierOfTool = (toolName: string): string => `${POLICY_NAMESPACE}::Action::tool.${toolName}`;

/** The Cedar action schema for every tool in {@link DOGWOOD_TOOL_INPUT_FIELDS}. */
export function buildToolActionSchema(): string {
	const actions = Object.entries(DOGWOOD_TOOL_INPUT_FIELDS).map(([toolName, fields]) => {
		const inputFields = fields.map((field) => `${field.name}${field.required ? "" : "?"}: String`).join(", ");
		return `  action "tool.${toolName}" appliesTo { principal: [Agent], resource: [Procedure], context: { input: { ${inputFields} }, operator: { acting_user: String, organization: String, role: String, bot: String, channel: String, turn: String } } };`;
	});
	return `namespace ${POLICY_NAMESPACE} {\n  entity Agent;\n  entity Procedure;\n${actions.join("\n")}\n}`;
}

/** The arguments a rule can read for a call: the tool's fields trimmed to the limit, plus the program of a terminal command. Null for an unknown tool. */
export function contextInputOfCall(toolName: string, toolArguments: Readonly<Record<string, string>>): Record<string, string> | null {
	const fields = DOGWOOD_TOOL_INPUT_FIELDS[toolName];
	if (fields === undefined) return null;
	const input: Record<string, string> = {};
	for (const field of fields) {
		const value = toolArguments[field.name];
		if (value !== undefined) input[field.name] = value.slice(0, MAXIMUM_LOGGED_ARGUMENT_CHARACTERS);
	}
	if (toolName === "run_terminal") input["program"] = programNameOfCommand(toolArguments["command"] ?? "");
	return input;
}

/** The part of a call's arguments that policy history stores. Null for an unknown tool. */
export function loggedInputOfCall(toolName: string, toolArguments: Readonly<Record<string, string>>): Record<string, string> | null {
	const input = contextInputOfCall(toolName, toolArguments);
	if (input === null) return null;
	for (const neverStored of ARGUMENTS_NEVER_STORED[toolName] ?? []) delete input[neverStored];
	return input;
}
