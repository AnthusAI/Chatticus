/** One refused call as the policy denials route answers it. */
export type PolicyDenial = {
  denial_id: string;
  bot_id: string;
  channel_id: string;
  turn_id: string;
  acting_user: string;
  layer: "operator" | "access";
  tool_name: string;
  rule_identifiers: readonly string[];
  reason: string;
  occurred_at: string;
};

const WHAT_THE_TOOL_DOES: Readonly<Record<string, string>> = {
  read_workspace: "reading a file",
  write_workspace: "writing a file",
  edit_workspace: "editing a file",
  run_terminal: "running a terminal command",
  browse: "opening a web page",
  request_computer_capability: "asking for a computer capability",
  send: "sending a message",
  purchase: "making a purchase",
};

const WHAT_THE_RULE_SAYS: Readonly<Record<string, string>> = {
  members_cannot_purchase: "Only an owner can have a bot make a purchase.",
  cap_sends_per_hour: "A bot may send at most 10 messages an hour in one conversation.",
  cap_purchases_per_hour: "A bot may make at most 3 purchases an hour in one conversation.",
  cap_browses_per_hour: "A bot may open at most 60 web pages an hour in one conversation.",
  outsiders_cannot_run_terminal: "A person who is not in the organization cannot have a bot run terminal commands.",
  cap_terminal_commands_per_hour: "A bot may run at most 300 terminal commands an hour in one conversation.",
  participants_read_and_post: "Only people in a channel can read it and post in it.",
  owners_and_participants_add_people: "Only owners and people in a channel can add people to it.",
  never_cross_an_organization: "Nothing crosses from one organization to another.",
};

/** What the refused tool was for, in a few plain words. */
export function whatTheToolDoes(toolName: string): string {
  return WHAT_THE_TOOL_DOES[toolName] ?? `using the tool "${toolName}"`;
}

/** The rule's plain-English meaning, or the policy's own reason when the rule is not known here. */
export function whatTheRuleSays(denial: Pick<PolicyDenial, "rule_identifiers" | "reason">): string {
  const known = denial.rule_identifiers.flatMap((identifier) => WHAT_THE_RULE_SAYS[identifier] ?? []);
  return known.length > 0 ? known.join(" ") : denial.reason;
}

/** The headline of one refusal. */
export function denialHeadline(denial: Pick<PolicyDenial, "bot_id" | "tool_name">): string {
  return `${denial.bot_id} was stopped from ${whatTheToolDoes(denial.tool_name)}`;
}
