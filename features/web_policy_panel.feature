Feature: The Policy panel lists the calls the policy refused
  As an organization owner or member
  I want to see in plain words what was refused and why
  So that I can tell a rule doing its job from a rule in my way

  Scenario: An owner sees each refusal with the meaning of its rule
    Given the policy panel for an owner whose organization has these refusals:
      | bot | tool         | rule                          | channel  |
      | Pi  | run_terminal | outsiders_cannot_run_terminal | Planning |
      | Pi  | send         | cap_sends_per_hour            | Planning |
    When the policy panel loads
    Then the policy panel shows "Every call the policy has refused in the last 30 days."
    And the policy panel shows "Pi was stopped from running a terminal command"
    And the policy panel shows "A person who is not in the organization cannot have a bot run terminal commands."
    And the policy panel shows "Pi was stopped from sending a message"
    And the policy panel shows "cap_sends_per_hour"

  Scenario: A member is told the list covers only their own calls
    Given the policy panel for a member whose organization has these refusals:
      | bot | tool     | rule                    | channel  |
      | Pi  | purchase | members_cannot_purchase | Planning |
    When the policy panel loads
    Then the policy panel shows "The calls the policy refused on your behalf in the last 30 days."
    And the policy panel shows "Only an owner can have a bot make a purchase."

  Scenario: An organization with no refusals says so
    Given the policy panel for an owner whose organization has these refusals:
      | bot | tool | rule | channel |
    When the policy panel loads
    Then the policy panel shows "Nothing has been refused."

  Scenario: A log that cannot be read offers another try
    Given the policy panel for an owner whose policy log answers with status 503
    When the policy panel loads
    Then the policy panel shows "The policy log could not be read (HTTP 503)."
    And the policy panel shows "Try again"
