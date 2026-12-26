import { describe, expect, it } from "vitest";
import { denialHeadline, whatTheRuleSays, whatTheToolDoes } from "./policy-denials";

describe("policy denial wording", () => {
  it("names what a known tool does and falls back to the tool name", () => {
    expect(whatTheToolDoes("run_terminal")).toBe("running a terminal command");
    expect(whatTheToolDoes("mystery_tool")).toBe('using the tool "mystery_tool"');
  });

  it("explains a known rule and falls back to the policy's own reason", () => {
    expect(whatTheRuleSays({ rule_identifiers: ["members_cannot_purchase"], reason: "x" })).toBe("Only an owner can have a bot make a purchase.");
    expect(whatTheRuleSays({ rule_identifiers: ["a_new_rule"], reason: 'Blocked by organization policy rule "a_new_rule".' })).toBe('Blocked by organization policy rule "a_new_rule".');
  });

  it("writes the headline from the bot and the tool", () => {
    expect(denialHeadline({ bot_id: "Ada", tool_name: "purchase" })).toBe("Ada was stopped from making a purchase");
  });
});
