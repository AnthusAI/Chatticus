import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { denialHeadline, whatTheRuleSays, whatTheToolDoes } from "./policy-denials";

describe("policy denial wording", () => {
  it("names what a known tool does and falls back to the tool name", () => {
    assert.equal(whatTheToolDoes("run_terminal"), "running a terminal command");
    assert.equal(whatTheToolDoes("mystery_tool"), 'using the tool "mystery_tool"');
  });

  it("explains a known rule and falls back to the policy's own reason", () => {
    assert.equal(whatTheRuleSays({ rule_identifiers: ["members_cannot_purchase"], reason: "x" }), "Only an owner can have a bot make a purchase.");
    assert.equal(whatTheRuleSays({ rule_identifiers: ["a_new_rule"], reason: 'Blocked by organization policy rule "a_new_rule".' }), 'Blocked by organization policy rule "a_new_rule".');
  });

  it("writes the headline from the bot and the tool", () => {
    assert.equal(denialHeadline({ bot_id: "Ada", tool_name: "purchase" }), "Ada was stopped from making a purchase");
  });
});
