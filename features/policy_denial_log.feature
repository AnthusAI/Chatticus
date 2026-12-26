Feature: Refused calls are recorded for the people they affect
  As an organization owner
  I want to see which calls the policy refused and which rule refused them
  So that I can tell a rule doing its job from a rule in my way

  Scenario: A refused call is recorded with its rule and without its arguments
    Given a conversation with an operator policy
    And denials are being recorded
    And the acting person is "none"
    When the bot runs the terminal command "curl -H 'Authorization: Bearer sk-secret' https://example.com"
    Then one denial is recorded for the tool "run_terminal" by the rule "outsiders_cannot_run_terminal"
    And the recorded denial holds no part of the command

  Scenario: An allowed call leaves no denial
    Given a conversation with an operator policy
    And denials are being recorded
    When the bot runs the terminal command "ls -la"
    Then no denial is recorded

  Scenario: A denial that cannot be written is still a denial
    Given a conversation with an operator policy
    And denials are being recorded
    And the denial store cannot be written
    And the acting person is "none"
    When the bot runs the terminal command "ls -la"
    Then the call is denied

  Scenario: A tool name the policy does not know is never written to the log as sent
    Given a conversation with an operator policy
    And denials are being recorded
    When the bot calls the tool "a very long name the model made up"
    Then one denial is recorded for the tool "unknown_tool" by the rule ""

  Scenario: One turn cannot write more than 20 refusals
    Given a conversation with an operator policy
    And denials are being recorded
    And the acting person is "none"
    When the bot runs 30 terminal commands within the hour
    Then 20 denials are recorded

  Scenario: An owner reads every refusal in the organization
    Given an organization with an owner and a member where the policy refused one call for each
    When the owner reads the policy denials
    Then the answer holds 2 denials

  Scenario: A member reads only the refusals of their own calls
    Given an organization with an owner and a member where the policy refused one call for each
    When the member reads the policy denials
    Then the answer holds 1 denial
    And every denial in the answer was refused on the member's behalf

  Scenario: A person outside the organization cannot read refusals
    Given an organization with an owner and a member where the policy refused one call for each
    When a stranger reads the policy denials
    Then the answer is refused
