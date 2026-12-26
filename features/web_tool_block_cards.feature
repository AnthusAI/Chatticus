Feature: A tool call the gate stopped is shown as what it is
  As a member reading a conversation
  I want a stopped call to say why it was stopped and that it did not happen
  So that I do not wait for something that was refused

  Scenario: A call that needs a person's approval names the rule and says it was not made
    When the tool "purchase" fails with the output:
      """
      Tool call blocked: Approval needed: "purchase" is a consequential action, and consequential actions need a person to approve the exact call (rule "consequential_actions_need_approval"). Approval is not available in this turn, so the call was not made.
      """
    Then the card shows "Reported as needing a person's approval"
    And the card shows "consequential_actions_need_approval"
    And the card shows "nothing is waiting"
    And the card does not show "Waiting"

  Scenario: A call the operator policy blocked names its rule
    When the tool "send" fails with the output:
      """
      Tool call blocked: Blocked by organization policy rule "cap_sends_per_hour".
      """
    Then the card shows "Blocked by organization policy"
    And the card shows "cap_sends_per_hour"

  Scenario: A call that ran is never shown as blocked, even when its page quotes the sentence
    When the tool "browse" succeeds with the output:
      """
      Tool call blocked: Approval needed: "purchase" is a consequential action (rule "consequential_actions_need_approval").
      """
    Then the card does not show "Reported as needing"
    And the card does not show "Blocked by organization policy"
