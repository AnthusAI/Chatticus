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

  Scenario: A member acting for the run cannot purchase
    Given the acting person is "member"
    When the bot purchases "a desk lamp"
    Then the last purchase is denied by the rule "members_cannot_purchase"

  Scenario: An owner acting for the run can purchase
    Given the acting person is "owner"
    When the bot purchases "a desk lamp"
    Then the call is allowed

  Scenario: A tool the policy does not cover is denied
    When the bot calls the tool "mystery_tool"
    Then the call is denied

  Scenario: A call that cannot be recorded is denied
    Given the policy history cannot be written
    When the bot calls the tool "read_workspace" for the file "/workspace/notes.txt"
    Then the call is denied

  Scenario: A person outside the organization cannot run terminal commands through the bot
    Given the acting person is "none"
    When the bot runs the terminal command "ls -la"
    Then the last terminal command is denied by the rule "outsiders_cannot_run_terminal"

  Scenario: A member's terminal command is allowed
    Given the acting person is "member"
    When the bot runs the terminal command "ls -la"
    Then the call is allowed

  Scenario: Terminal commands are never kept in the policy history
    When the bot runs the terminal command "curl -H 'Authorization: Bearer sk-secret' https://example.com"
    Then the policy history holds the program "curl" and no part of the command

  Scenario: A role the policy does not recognise cannot run terminal commands
    Given the acting person is "guest"
    When the bot runs the terminal command "ls -la"
    Then the last terminal command is denied by the rule "outsiders_cannot_run_terminal"

  Scenario: The terminal cap denies the 301st command in an hour
    When the bot runs 301 terminal commands within the hour
    Then the 301st terminal command is denied by the rule "cap_terminal_commands_per_hour"

  Scenario: A program that is not well known is kept only as "other"
    When the bot runs the terminal command "sk-live-abcdef0123456789 --flag"
    Then the policy history holds the program "other" and no part of the command

  Scenario: A rule that fails while it is evaluated denies the call
    Given a conversation whose forbid rule fails while it is evaluated
    When the bot calls the tool "read_workspace" for the file "/workspace/notes.txt"
    Then the call is denied
    And the denial reads "Blocked by organization policy: the policy could not be evaluated"

  Scenario: A person outside the organization cannot use the task tool through the bot
    Given the acting person is "none"
    When the bot uses the "task" tool with the action "get"
    Then the call is denied
    And the denial reads "Blocked by organization policy rule"

  Scenario: A person outside the organization cannot use the board tool through the bot
    Given the acting person is "guest"
    When the bot uses the "board" tool with the action "list"
    Then the call is denied

  Scenario: A member can use the task and board tools
    Given the acting person is "member"
    When the bot uses the "task" tool with the action "create"
    Then the call is allowed

  Scenario: The task tool is capped at 200 calls an hour
    When the bot uses the "task" tool 201 times within the hour
    Then the 201st data tool call is denied by the rule "cap_task_calls_per_hour"

  Scenario: A turn started by another bot may use the task and board tools
    Given the acting person is "bot"
    When the bot uses the "task" tool with the action "get"
    Then the call is allowed

  Scenario: A turn started by another bot may not run terminal commands
    Given the acting person is "bot"
    When the bot runs the terminal command "ls -la"
    Then the last terminal command is denied by the rule "outsiders_cannot_run_terminal"
