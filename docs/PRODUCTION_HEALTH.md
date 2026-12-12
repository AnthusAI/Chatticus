# Production health: what raises an alarm and what to do

Why this exists: on 2026-12-10 every production turn failed with "The model provider rejected the API key" and no alarm
fired, because a turn that fails cleanly is not a Lambda error. These alarms watch the outcome of turns and the health of
the model key itself. Every alarm notifies the environment's alarm topic (`chatticus-<environment>-alarms`) and exists in
development, staging and production.

## Metrics

All are CloudWatch embedded metric lines written to standard output by the Lambdas, in the namespace
`Chatticus/<environment>`. They need no API call and no extra IAM permission.

| Metric | Written by | Dimension |
| --- | --- | --- |
| `TurnsCompleted` | the turn executor when a turn completes | none |
| `TurnsFailed` | the turn executor when a turn fails | `FailureClass`: `provider_authentication`, `provider_other`, `deadline`, `policy_unavailable`, `other` |
| `OperatorPolicyUnavailable` | the operator policy decider and the channel access policy when they cannot decide | none |
| `ModelKeyProbeSucceeded` | the `ModelKeyProbe` Lambda every 15 minutes | none |

No tenant, user, bot or channel appears in a dimension. The only extra property is `turn_id`.

## Alarms

| Alarm | Fires when | What to do |
| --- | --- | --- |
| `turns-failed-share` | more than half of the turns finished in 15 minutes failed, and at least 3 did | Read `TurnsFailed` by `FailureClass`, then the TurnExecutor logs for `provider_failed` lines |
| `provider-authentication-failures` | one or more turns failed with `provider_authentication` in 5 minutes | Replace the stored model key (the SSM parameter named by `openAiApiKeyParameterName`), then confirm `ModelKeyProbeSucceeded` returns to 1 |
| `operator-policy-unavailable` | five or more policy decisions could not be made in 5 minutes, so tool calls are blocked | Look for `operator_policy_error` and `access_policy_error` log lines |
| `model-key-probe-failing` | the probe reported 0 for two 15 minute periods in a row, or stopped reporting (missing data breaches) | Read the `model_key_probe` log line for the HTTP status and error code |
| `modelkeyprobe-errors` | the probe Lambda itself raised an error | The standard function error alarm |

## The model key probe

`conversation/src/lambdas/model-key-probe.ts` reads the key from SSM on every run, never from a cached value, and lists
models with it. Listing models costs no tokens. It logs the HTTP status and the provider's error code and never the key.
