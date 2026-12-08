# Operator policy with Dogwood

Chatticus is the operator of every agent run. Beside the authority layer in `conversation/src/pi/gate.ts` (the turn's grant, the member's standing, immutable approval), every tool call is decided by a Dogwood operator policy that looks at what the conversation has already done.

- The policy source is `conversation/src/policy/dogwood/operator-policy.ts`. Every rule has an `@id`, and a denial names it. Authors cannot see or change it.
- The action schema is built from `DOGWOOD_TOOL_INPUT_FIELDS` in `tool-action-schema.ts`. Actions are named `Tactus::Action::"tool.<name>"` so the same file can later be passed to Tactus runs. Arguments that carry user content are left out of the schema and so out of history.
- History is one DynamoDB item per decided call in the messaging table, under the conversation (organization, bot, channel). Items expire after two days; the decider replays the last 24 hours when it first decides in a turn, so a takeover by another owner sees the same history.
- Any failure to decide is a denial: an unknown tool, a thrown authorizer, a wasm trap, or a history write that failed. After a trap the process stops using the module.
- The package reads its wasm file from beside its script, so Lambda bundles install `@aws/dogwood-wasm` as a node module and the code loads it with `createRequire`.
- The measurements behind the choice are in `spikes/dogwood-pi-gate/README.md`.

Counting rules include the call being decided, so a cap of `> 10` allows ten calls in the window and denies the eleventh.
