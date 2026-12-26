# Model credentials

The target is no long-lived OpenAI key at all: each environment's functions trade their AWS identity for a short-lived OpenAI access token (OpenAI Workload Identity Federation). The stored key below is the fallback until an environment is switched over, and the way back if federation breaks.

## OpenAI Federation

How it works: the function's IAM role calls `sts:GetWebIdentityToken` (audience `https://api.openai.com/v1`, ES384, 300 seconds), posts that token to `https://auth.openai.com/oauth/token` as an OAuth token exchange naming the identity provider and service account, and receives an access token that is used as the bearer credential. The code is `conversation/src/lambdas/openai-key.ts`; it holds the token in `OPENAI_API_KEY` and renews it at half its lifetime (the token lives at most the five minutes of the AWS identity token it came from, so a timer renews it during long turns and the front door renews it on each request), so Pi and the model gateway need no change and the code carries across a Pi upgrade.

An environment uses federation when both SSM String parameters hold values, and the stored key otherwise:

| What | SSM parameter |
| --- | --- |
| OpenAI identity provider id | `/chatticus/<environment>/thin-turn/openai-identity-provider-id` |
| OpenAI service account id | `/chatticus/<environment>/thin-turn/openai-service-account-id` |

Setup is code on both sides:

- AWS: every environment's control plane stack declares `OutboundWebIdentityFederation` (`infra/lib/outbound-web-identity-federation.ts`). It switches on outbound federation for the account if it is off, stores the account's issuer URL in `/chatticus/<environment>/thin-turn/aws-outbound-issuer-url`, and is retained: deleting a stack never switches the account setting off. The stack also publishes the IAM roles that may exchange their identity in `/chatticus/<environment>/thin-turn/openai-federation-role-arns`. Deploying the control plane does all of this.
- OpenAI: `conversation/bin/provision-openai-federation.ts` creates the identity provider, one project service account per environment, and one federation rule per function role, reading the issuer and role ARNs from those parameters and writing the two id parameters above. It creates only what is missing, so it is safe to run again after any deploy that adds a role. OpenAI attaches an API key to every new service account, and the script deletes it in the run that created the account. If it finds an API key on a service account that already existed, it stops and names the key; `--delete-existing-service-account-keys` deletes it once you have checked it is not in use. `--check` prints what would be created or deleted. Rules use the service account's default permissions: OpenAI's rule scopes are not documented well enough to restrict them safely, so the limit today is that each service account lives in the one Chatticus project.

The one input that cannot be code is an OpenAI admin key, because OpenAI will not let a workload create its own trust. Create it in the OpenAI dashboard, put it in a file, run the script from the owner's Mac (`AWS_PROFILE=chatticus-production npx tsx conversation/bin/provision-openai-federation.ts --project-id <id> --admin-key-file <file> --environments development`; `--check` first lists what it would create). `--environments` is required: do development first, verify a turn answers with the federated token, then name staging and production, because writing an environment's id parameters switches it over, then delete the file and revoke the key. Nothing stores the admin key, and no environment holds it, so it is not another long-lived key at rest.

Switching back: delete or blank either parameter; functions use the stored key at their next renewal. Each function logs a `credential_source` line (`federation` or `stored_key`) when its source changes, and the model key probe tests whichever credential is in use. A function that cannot get a model credential at cold start still serves every non-model route.

# Stored key rotation

Each environment (development, staging, production) has its own OpenAI key, created for Chatticus in the OpenAI project named Chatticus and named `chatticus-<environment>`. A key is never shared between environments and never copied from another project's `.env`.

## Where a key lives

| What | SSM parameter | Type |
| --- | --- | --- |
| The key | `/chatticus/<environment>/thin-turn/openai-api-key` | SecureString |
| Its expiry | `/chatticus/<environment>/thin-turn/openai-api-key-expires-on` | String, `YYYY-MM-DD` or `none` |
| Its dashboard name | `/chatticus/<environment>/thin-turn/openai-api-key-label` | String |

The names come from `infra/lib/environments.ts`. Only the control plane functions that call the model can read the key parameter.

## Who can create a key

Only the owner, in the OpenAI dashboard. Create it inside the Chatticus project, restricted to the model endpoints the product calls, and note any expiry date.

## Rotating a key

1. Create the new key in the OpenAI dashboard.
2. On the owner's Mac, after `aws login`, run once per environment, with the value on standard input (a file or a prompt, never a chat message or a command line argument):

   `sh infra/rotate-model-key.sh <environment> --label chatticus-<environment> --expires-on <date|none> --yes < new-key-file`

   The script checks the key with the provider, writes the three parameters and compares the last four characters. It prints only those four characters.
3. Functions re-read the key at most every five minutes, and immediately after the provider rejects the key they hold. There is no restart step.
4. Delete the file that held the key.

## Revoking a key

Revoke it in the OpenAI dashboard after the replacement is stored and one turn has answered in that environment.
