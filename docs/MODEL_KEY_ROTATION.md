# Model key rotation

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
