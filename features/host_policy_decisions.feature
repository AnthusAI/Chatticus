Feature: The host decides tool calls for a container's turn
  As the operator of an organization computer
  I want the container to ask the control plane before each tool call
  So that the policy and its history never enter the container, where the model's commands run

  The container holds the same turn-bound token it uses for the model gateway.
  The control plane holds the operator policy and the conversation's history,
  decides the call, and records it. A container that cannot get an answer is
  denied.

  Background:
    Given an empty control plane backed by a durable messaging store with HTTP
    And tenant "anthus" user "ryan" has a channel with a named bot "Helper"
    And bot "Helper" has an active turn owned by a container owner
    And the container holds a session token for its turn valid for 300 seconds

  Scenario: The host allows a call under the policy
    When the container asks the host to decide the tool "read_workspace" with the argument "path" set to "/workspace/notes.txt"
    Then the host allows the call

  Scenario: The host counts the container's calls and denies one over the cap
    When the container asks the host to decide the tool "send" 11 times with the argument "recipient" set to "alex@example.com"
    Then the last answer denies the call by the rule "cap_sends_per_hour"

  Scenario: A call the host refuses is written to the organization's denial log
    When the container asks the host to decide the tool "send" 11 times with the argument "recipient" set to "alex@example.com"
    Then the organization's denial log holds one refusal of "send" by the rule "cap_sends_per_hour"

  Scenario: A token that is not for this turn's owner cannot ask
    Given the container's lease runs out and the owner "owner-2" takes the turn over
    When the container asks the host to decide the tool "read_workspace" with the argument "path" set to "/workspace/notes.txt"
    Then the host answers with status 403

  Scenario: A request with no token cannot ask
    When the container asks the host to decide a call without a token
    Then the host answers with status 401

  Scenario: A container that cannot reach the host is denied
    When a container asks a host that cannot be reached to decide the tool "read_workspace"
    Then the call is denied because the host's policy could not be reached

  Scenario: The gateway refuses a model the price book does not list
    When the container asks the model gateway for an answer with the body:
      """
      {"model": "model-the-price-book-does-not-list", "stream": true, "input": []}
      """
    Then the gateway answers with status 400
    And no request reached the vendor
