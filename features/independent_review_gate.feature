Feature: Risky changes need an independent review of the exact commit
  As the owner
  I want risky changes read by a reviewer that did not write them
  So that security code does not reach production on its author's word alone

  Scenario: A change outside the risky paths passes without a review
    Given a pull request that changes only "web/app/chat/page.tsx"
    Then the independent review gate passes

  Scenario: A change to the tool gate fails without a review
    Given a pull request that changes "conversation/src/pi/gate.ts"
    And no review comment names its head commit
    Then the independent review gate fails
    And the failure lists "conversation/src/pi/gate.ts"

  Scenario: A review of the head commit passes the gate
    Given a pull request that changes "conversation/src/pi/gate.ts"
    And a comment "Independent review: pass" names its head commit
    Then the independent review gate passes

  Scenario: A new commit after the review needs a new review
    Given a pull request that changes "conversation/src/pi/gate.ts"
    And a comment "Independent review: pass" names an earlier commit
    Then the independent review gate fails

  Scenario: A review from a stranger does not count
    Given a pull request that changes "conversation/src/pi/gate.ts"
    And a comment "Independent review: pass" from a stranger names its head commit
    Then the independent review gate fails

  Scenario: A pull request cannot loosen its own gate
    Given a pull request that changes ".github/independent-review-paths.txt"
    Then the independent review gate fails
    And the failure lists ".github/independent-review-paths.txt"
