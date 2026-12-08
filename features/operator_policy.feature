Feature: The organization's operator policy decides every agent tool call
  As the operator of Chatticus
  I want rules that authors and bots cannot change to see what each agent has already done
  So that limits such as an hourly cap on sends hold across turns, restarts and takeovers

  Background:
    Given a conversation with an operator policy

  Scenario: Calls under the cap are allowed
    When the bot sends 10 messages within the hour
    Then every send is allowed

  Scenario: A call over the hourly cap is denied and names its rule
    When the bot sends 11 messages within the hour
    Then the 11th send is denied by the rule "cap_sends_per_hour"
    And the denial reads "Blocked by organization policy rule"

  Scenario: The history survives a new owner taking the turn over
    Given the bot has sent 10 messages within the hour
    When another owner takes the conversation over
    And the bot sends 1 more message
    Then the last send is denied by the rule "cap_sends_per_hour"

  Scenario: Calls older than the window no longer count
    Given the bot has sent 10 messages within the hour
    When 2 hours pass
    And the bot sends 1 more message
    Then the last send is allowed

  Scenario: A tool the policy does not cover is denied
    When the bot calls the tool "mystery_tool"
    Then the call is denied

  Scenario: A call that cannot be recorded is denied
    Given the policy history cannot be written
    When the bot calls the tool "read_workspace" for the file "/workspace/notes.txt"
    Then the call is denied
