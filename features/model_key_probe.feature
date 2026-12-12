Feature: The model key probe reports whether the stored key works
  As the owner of an environment
  I want the stored model key tested on a schedule without spending tokens
  So that an expired or revoked key raises an alarm even when nobody is using the product

  Scenario: A working key reports success
    Given the model provider accepts the stored key
    When the model key probe runs
    Then the probe writes "ModelKeyProbeSucceeded" with value 1

  Scenario: A rejected key reports failure and never logs the key
    Given the model provider rejects the stored key
    When the model key probe runs
    Then the probe writes "ModelKeyProbeSucceeded" with value 0
    And no log line of the probe contains the stored key

  Scenario: A key that cannot be read reports failure
    Given the stored key cannot be read
    When the model key probe runs
    Then the probe writes "ModelKeyProbeSucceeded" with value 0

  Scenario: The probe reads the key again on every run
    Given the model provider rejects the stored key
    And the model key probe ran
    When the stored key is replaced by a working key
    And the model key probe runs
    Then the probe writes "ModelKeyProbeSucceeded" with value 1
