Feature: Every finished turn is counted by outcome
  As the owner of an environment
  I want each finished turn counted as completed or failed, and failures sorted by cause
  So that an alarm can tell me within minutes that turns keep failing, instead of me finding out by hand

  A turn that fails cleanly is not a function error, so the existing function alarms stay quiet when the
  model key is dead. The control plane therefore writes one metric line for every turn that reaches an
  end, and one for every policy decision that could not be made.

  Background:
    Given an empty control plane with turn recovery enabled
    And tenant "anthus" user "ryan" has a channel with a named bot "Assistant"

  @owner-log
  Scenario: A completed turn is counted as completed
    Given the model answers "Done."
    When user "ryan" of tenant "anthus" posts "hello" addressed to bot "Assistant" on the channel
    And bot "Assistant" completes one turn
    Then one turn outcome metric "TurnsCompleted" was written for the turn

  @owner-log
  Scenario: A rejected model key is counted as a provider authentication failure
    Given the model provider answers every request with status 401 and error code "invalid_api_key"
    When user "ryan" of tenant "anthus" posts "hello" addressed to bot "Assistant" on the channel
    And bot "Assistant" runs one computerless worker turn against that provider
    Then the turn has failed with reason "The model provider rejected the API key."
    And one turn outcome metric "TurnsFailed" with failure class "provider_authentication" was written for the turn
    And no turn outcome metric "TurnsCompleted" was written

  @owner-log
  Scenario: A provider outage is counted as another provider failure
    Given the model provider answers every request with status 503 and error code "overloaded"
    When user "ryan" of tenant "anthus" posts "hello" addressed to bot "Assistant" on the channel
    And bot "Assistant" runs one computerless worker turn against that provider
    Then one turn outcome metric "TurnsFailed" with failure class "provider_other" was written for the turn

  @owner-log
  Scenario: A turn that passes its deadline is counted as a deadline failure
    Given the model holds its first request
    And the model may stay silent for 5000 milliseconds before the turn is failed
    When user "ryan" of tenant "anthus" posts "please finish the report" addressed to bot "Assistant" on the channel
    And bot "Assistant" starts a turn
    And the model is waiting on its first request
    And the started turn finishes
    Then one turn outcome metric "TurnsFailed" with failure class "deadline" was written for the turn

  @owner-log
  Scenario: A turn metric carries no tenant, user, bot or channel
    Given the model provider answers every request with status 401 and error code "invalid_api_key"
    When user "ryan" of tenant "anthus" posts "hello" addressed to bot "Assistant" on the channel
    And bot "Assistant" runs one computerless worker turn against that provider
    Then the turn outcome metric lines name only the turn

  @owner-log
  Scenario: A policy that cannot decide is counted
    Given a conversation with an operator policy
    And the policy history cannot be written
    When the bot calls the tool "read_workspace" for the file "/workspace/notes.txt"
    Then the call is denied
    And one metric "OperatorPolicyUnavailable" was written
