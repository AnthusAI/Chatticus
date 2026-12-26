# Operator policy with Dogwood

Chatticus is the operator of every agent run. Beside the authority layer in `conversation/src/pi/gate.ts` (the turn's grant, the member's standing, immutable approval), every tool call is decided by a Dogwood operator policy that looks at what the conversation has already done.

- The policy source is `conversation/src/policy/dogwood/operator-policy.ts`. Every rule has an `@id`, and a denial names it. Authors cannot see or change it.
- The action schema is built from `DOGWOOD_TOOL_INPUT_FIELDS` in `tool-action-schema.ts`. Actions are named `Tactus::Action::"tool.<name>"` so the same file can later be passed to Tactus runs. Arguments that carry user content are left out of the schema and so out of history.
- History is one DynamoDB item per decided call in the messaging table, under the conversation (organization, bot, channel). Items expire after two days; the decider replays the last 24 hours when it first decides in a turn, so a takeover by another owner sees the same history.
- Terminal commands are readable by rules while a call is decided but are never stored: history keeps only the name of a well-known program (git, ls, node and so on) or "other". Rules: `outsiders_cannot_run_terminal` (only owners and members may; any other role is refused) and `cap_terminal_commands_per_hour` (300 an hour per bot per channel, and refused calls count toward it like they do for the other caps; Kanbus tracks that). Network egress from a computer is not limited by this policy; that is an infrastructure change still open in Kanbus.
- The `task` and `board` tools skip the capability grant (they touch only the organization's own records) but are decided by the operator policy like every other tool: `outsiders_cannot_use_task_tool`, `outsiders_cannot_use_board_tool` (only owners, members and a bot that handed the turn off; a bot's hand-off turn gets the role `bot`, which may use these two tools but not run terminal commands; the role does not yet carry who started the chain, so before live bot to bot hand-off ships the role must be derived from that person, Kanbus chatticus-5969a0) and a cap of 200 calls an hour each (`cap_task_calls_per_hour`, `cap_board_calls_per_hour`, per bot per channel).
- Any failure to decide is a denial: an unknown tool, a rule that fails while it is evaluated, a thrown authorizer, a wasm trap, or a history write that failed. After a trap the process stops using the module.
- The package reads its wasm file from beside its script, so Lambda bundles install `@aws/dogwood-wasm` as a node module and the code loads it with `createRequire`.
- The measurements behind the choice are in `spikes/dogwood-pi-gate/README.md`.

Counting rules include the call being decided, so a cap of `> 10` allows ten calls in the window and denies the eleventh.

## Access policy

Who may touch a channel is decided by a second Dogwood policy, `conversation/src/policy/dogwood/access-policy.ts`, over entities built from the stored channel and the signed-in caller on each decision, so there is no second copy of membership to keep right. Reading a channel or its turns, and adding a person to a channel, go through it. The last rule forbids anything across organizations and no permit can override it. If the policy cannot decide, the caller gets a retryable 503, never an allowance. Posting a message and the data tools still use their own participant checks and move over in later steps.

## Host-side decisions

A container owner holds neither the policy nor the history. It asks `POST /orgs/{tenant_id}/model-gateway/v1/policy/decide` with the same turn-bound token it uses for the model gateway, and a call the host cannot be asked about is denied. The model gateway itself refuses any model the price book does not list.

## Facts about who the run acts for

Rules can read `context.operator`: the acting user (the author of the message that started the turn), organization, role, bot, channel and turn, all ids or enumerated values. The host resolves them from the stored membership on every call, so a member removed during a turn loses their role at the next tool call. They are not stored in history. The first rule that uses them forbids `purchase` unless the acting user is an owner.

Posting a message now goes through the access policy as well: `requireParticipant` decides `post_channel` for humans, bots and external senders. The bot board tool keeps its own board service scoping for now.

## Rolling out and rolling back

Policy history holds one event per decided call. A version replays the last 24 hours when it first decides in a turn, and since the task and board tools joined the schema it skips any recorded action it does not declare. A version older than that fails to replay history that holds task or board events, which refuses every tool in that conversation until the events expire. So the release that adds an action must not be rolled back to a version before the skip, or the policy history must be cleared first; no script clears it yet (Kanbus chatticus-68e8cb).
