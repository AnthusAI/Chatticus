# AGENTS.md


## Project management with Kanbus

Use Kanbus for task management.
Why: Kanbus task management is MANDATORY here; every task must live in Kanbus.
When: Create/update the Kanbus task before coding; close it only after the change lands.
How: See CONTRIBUTING_AGENT.md for the Kanbus workflow, hierarchy, status rules, priorities, command examples, and the mistakes to avoid. Never inspect project/ or issue JSON directly (including with cat or jq); use Kanbus commands only.
Performance: Prefer kbs (Rust) when available; the Python kanbus is equivalent but slower (it is a separate tool, not part of this repo).
Warning: Editing project/ directly violates The Way. Do not read or write anything in project/; work only through Kanbus.

Kanbus board and wiki commits are **project management, not product**. After `kbs` create/update/comment/close (or a wiki edit), commit those files on `develop` and push `origin develop`. **Do not open a pull request.** Do not use a feature branch or worktree. Do not wait for CI or a reviewer. A PR is for product behavior and production code (`conversation/`, `web/`, `infra/`, `features/`, `computer/`). See CONTRIBUTING_AGENT.md.

**Agent provenance:** AI coding agents must set `KANBUS_AGENT_PLATFORM` and `KANBUS_AGENT_MODEL` (prefer also `KANBUS_AGENT_NAME` / `KANBUS_AGENT_SETTINGS`) on every `kbs create` and `kbs comment`, or pass the matching `--agent-*` flags. Humans are exempt. Details in CONTRIBUTING_AGENT.md.

**Product git policy (this repo):** bots and coding agents may commit and open pull requests into `develop` (not `main`). `develop` is the continuous-integration branch; merge accepted green product work there. `main` is the release branch only — promote `develop` → `main` when you intend a release. Do not merge product work straight to `main`.

## What this project is

Chatticus is a named-teammate product: persistent bots, an organization-scoped Linux
computer, approvals, skills, routines, and a pull-based worker protocol that
can run the computer on AWS or on local hardware.

The product name is **Chatticus**. The production product workspace is at
**hey.chattic.us**. The marketing site and its private SaaS layer are the
private `AnthusAI/Chattic.us-web` repo, serving **chattic.us**; this repo
knows nothing about that one (see Kanbus epic `chatticus-3926bc` for the
public/private boundary). Do not add marketing routes, billing code, or
account/payment state to this repo.

Do not describe this product as a clone, port, or copy of any third-party
agent product. Do not use third-party product names for Chatticus bots, the
computer, skills, routines, or the worker protocol.

v1's LLM is **OpenAI**. Amazon Bedrock may follow. Do not assume or add an
xAI client. The model vendor is not the product name.

## Behavior-driven design (outside-in, for real)

Chatticus is a **behavior-driven** project. Gherkin features in `features/`
are the product narrative: they tell the story of what the system is, how it
works, and how to use it. They are the primary documentation for both humans
and future agents. A new reader (person or agent) should be able to read the
`.feature` files in order and understand the system.

- **Behavior changes start in `features/`.** Write or change the Gherkin
  scenario first (Given/When/Then), then implement the TypeScript steps in
  `conversation/features-support/steps/`, then the production code. This is outside-in. Do not
  write production code first and back-fill a scenario.
- **The features should read as a coherent narrative**, not a pile of
  isolated scenarios. Group related scenarios under one feature with a
  `Feature:` line that states the capability. Order scenarios within a
  feature so they tell a story (happy path, then variations, then errors).
  When a feature grows large, split by capability, not arbitrarily.
- **A vitest unit test is the exception, not the default.** Use it only for cases
  that genuinely cannot be expressed as behavior: pure unit tests of
  internal helpers, pure functions, serializers, parsers, data transforms,
  and structural/coverage guards (e.g. the account-origin scan). If a test
  describes user-observable behavior — an HTTP response, a route guard, a
  membership branch, a turn/stream event, a worker dispatch, an org-scoped
  access decision, a recovery or approval flow — it belongs in Gherkin, not
  vitest.
- **Regressions go to Gherkin.** When fixing a bug, add or extend a
  `.feature` scenario that fails before the fix and passes after. Do not
  add a vitest regression for behavior that has a Gherkin home.
- **Do not split one behavior across both.** A behavior lives in exactly
  one place: Gherkin. A pure helper lives in exactly one place: vitest.
  Two sources of truth for the same behavior is a defect.

`cucumber-js` from `conversation/` is the behavior gate. `vitest` is the unit
gate. Both must pass. Neither is a substitute for the other. Every feature
`cucumber-js` runs is named in `features/cucumber-features.txt`; a new
`.feature` file must be added to that list.

## Layout

- `docs/` — product, architecture, stack, roadmap, messaging, tasks,
  threat model. Read
  `docs/MESSAGING.md` before adding a cloud API, message store, or
  streaming path, and `docs/DESIGN_CHALLENGES.md` for the requirements,
  the non-requirements, why the design is shaped this way, and what is
  still open. `docs/FEASIBILITY_TESTS.md` holds the assumptions that are
  decided but unmeasured; run the test before building on the decision
  it gates. Read `docs/BRAND_GUIDELINES.md` before touching backgrounds,
  regions, or borders on any `web/` surface. Spike code is throwaway and
  does not go in `conversation/src`.
- `features/` — shared Gherkin. Behavior changes start here. The TypeScript
  steps live in `conversation/features-support/`.
- `conversation/` — the TypeScript control plane: HTTP front door, scheduler,
  roster, approvals, Pi-durable harness, workers, migration tools.
- `host-protocol/` and `computer/host/` — the host protocol and the computer
  host worker.
- `web/` — Next.js app: the product workspace at `/chat` and `/auth`
  (`hey.chattic.us` in production). No marketing routes -- those live in the
  private `AnthusAI/Chattic.us-web` repo (chatticus-3926bc), which depends
  on this repo's root package as its shared UI kit and brand tokens (see the
  `exports` map in the root `package.json`); don't remove or rename anything
  under that map without checking that repo. Root `package.json` workspaces
  `web` and `infra`. Avatars are procedural Vultus models (`anthus-vultus`),
  not Lottie.
- `computer/` — Docker image for the Linux workplace.
- `infra/` — AWS CDK.

## Working rules

- No emojis in code, docs, commit messages, or Gherkin.
- No backward-compatibility forks or "support both ways" branches. One
  correct path. Migrate data; do not keep dual readers.
- Long, clear names. No line-level comments. TSDoc on public TypeScript.
  Rustdoc later if a Rust worker appears.
- Gherkin in `features/` is the product narrative (see **Behavior-driven design**
  above). Implement TypeScript steps in `conversation/features-support/steps/`
  so `cucumber-js` from `conversation/` passes.
- `tenant_id` is required in worker registration, jobs, bots, computers,
  channels, and messages even while v1 has a single household tenant.
- A **channel** is the conversation object. There is no separate thread.
  A bot's model input is its own memory plus the channel's compacted
  view. Every bot on a channel reads it; only the addressed bot acts.

## Quality gates

### Pudicus Inspection Gate
To prevent secrets from leaking into the repository, Chatticus uses the `pudicus` pre-commit gate.
`pudicus` is a separate developer tool (distributed on PyPI, not part of this
repo's code). Install it globally and initialize the repo:
```bash
pip install pudicus
pudicus install
```

### Local Testing
After `npm ci` at the repo root. DynamoDB-backed tests and scenarios need moto:
`npm run moto:start` in one shell (port 5555), then
`export CHATTICUS_TEST_AWS_ENDPOINT=http://127.0.0.1:5555`.

```bash
cd conversation
npm run typecheck
npm test              # vitest
npm run test:features # cucumber-js, the behavior gate (features/cucumber-features.txt)
cd ../infra && npm test
cd ../web && npm test
```

The black-box acceptance runner (`conversation/bin/acceptance.ts`, always with
`--environment`) checks a deployed environment.

Do not declare worker-protocol work done if `cucumber-js` or `vitest` is failing.

Those gates are in-process. They use in-memory stores and moto. They do
not prove a CloudFront origin, SQS, or Lambda. To check the real stack,
sign in at [develop.chattic.us](https://develop.chattic.us) and send a message.

## Computer and Lambda

Do not put computer use or the display on Lambda. The reason is that
Lambda cannot hold a browser, a display, or a session-lifetime
connection. Cite the reason, not the rule: a computerless worker running
the pre-computer part of a model loop does not touch that premise and is
allowed. It is a worker, not the control plane.

Lambda is allowed for HTTP, auth callbacks, inbound webhooks, scheduled
wake-ups, and holding one turn's server-sent event stream.

## The cloud API

There are no persistent sockets in Chatticus. Do not add a WebSocket,
browser-side or worker-side. Do not add AppSync. Do not put a load
balancer in front of the API; its hourly floor exceeds the always-on
container the design avoids.

A stream is scoped to **one turn**, never to a chat tab or a login
session. That distinction is what lets the control plane be per-request.
If a proposal needs a connection that outlives a turn, it is wrong for
this architecture.

The transcript is DynamoDB. Do not add a relational instance or write a
schema migration; an always-on database breaks scale-to-zero.

EventBridge and SQS are not in the token path. EventBridge is for
routine wake-ups, worker starts, and device push. SQS is for turn jobs.

`docs/DESIGN_CHALLENGES.md` lists the requirements these rules serve and,
just as importantly, the **non-requirements**. Check a proposal against
both before arguing for a change. Two that are misread most often:

- Chatticus does not need token-by-token delivery. It needs a human
  watching a turn to see it progress. Coalesced chunks satisfy that.
- Chatticus does not need throughput or scale. One household, a handful
  of concurrent turns. Serverless here is about the idle floor. Do not
  engineer for load that does not exist.
- Chatticus does need a bot to answer while its computer is still
  booting. Readiness is per-capability. Never put one "computer ready"
  barrier in front of the agent loop, and never hold the agent behind
  snapshot hydration.
- The computer is summoned, not assumed. A turn may run on a
  computerless worker and escalate when it first needs the computer. An
  agent may call `start_computer` early, and a caller may declare
  `computer` at enqueue, but correctness must never depend on either:
  touching a computer tool escalates on its own. There is no
  `stop_computer` -- the computer is shared by the whole organization.

See `docs/MESSAGING.md` for the design and `docs/DESIGN_CHALLENGES.md`
for the reasoning. Do not add a CDK control-plane stack until the
placement questions listed there are answered.

The computer is the Ubuntu image in `computer/`. The same image must remain
runnable on Fargate, EC2, and local Docker.

Durable computer disk is an S3 snapshot plus a local cache on the current
host. Do not mount S3 as the container root. Do not live-migrate containers.
Pack I/O lives in `conversation/src/snapshot/`. See
`docs/COMPUTER_SNAPSHOTS.md`.

AWS resources exist only as CDK in `infra/`. Do not `aws s3 mb`, create
clusters, or click a bucket into existence. `cdk bootstrap` and
`cdk deploy` are the allowed AWS writes.

### IAM access keys (hard control)

Do **not** create IAM users or mint long-lived IAM access keys in this
repository, in CDK/Terraform/CloudFormation it deploys, or in scripts and
workflows Chatticus ships. Prefer GitHub OIDC deploy roles
(`infra/lib/github-deploy-stack.ts`), `sts:AssumeRole` (customer
cross-account and operator scripts), and Identity Center–compatible
sessions (`aws login`). Temporary keys forwarded from an existing OIDC or
AssumeRole session (for example SAM docker bundling) are not minting; storing
those values as standing GitHub or AWS secrets is. See `docs/AWS_AUTH.md`
for allowed paths, verification commands, and ops cleanup of legacy keys.

## Git

This repository is its own git repo. Do not commit Chatticus into the parent
`~/Projects` checkout.

`develop` is the continuous-integration branch. Merge accepted, green work
there as soon as it is ready. Do not park completed work on long-lived
feature branches waiting for `main`.

`main` is the release branch. Semantic-release runs only from `main`.
Do not treat a merge to `develop` as a production release. The release
workflow is local to this repo and authenticates with `GITHUB_TOKEN`;
do not call the platform-ci reusable workflow, which requires an
`anthusbot_gh_token` this repository does not have.

Open pull requests against `develop` for **product** work. Merge them
there as soon as sub-agent review is addressed and CI is green. Do not
park completed work on feature branches. Promote `develop` to `main`
when you intend a release, not as the daily integration path.

**Do not open a pull request for project management.** Kanbus issues,
comments, status changes, and `project/wiki` pages commit on `develop`
and push. No feature branch, no PR, no review loop. Mixing board files
into a product PR is also wrong: land the board on `develop` first.

## What a release is

A release is done only when one **Release** workflow run on `main` is green.
The run checks that CI passed on the released commit, deploys the control
plane, thin turn, auth and web to staging in that order, runs the staging
acceptance smoke test, deploys the same four to production, checks that the
production site and API answer, and ends with a report job that fails unless
every job succeeded. Dispatch it with `gh workflow run release.yml --ref main`.

A thread reports a release by linking that run and saying nothing the run does
not show. Never report a release from individual deploy runs. The eight
`deploy-{controlplane,thinturn,auth,web}-{staging,production}.yml` buttons are
for emergencies; a thread that uses one must say so and must not call the
result a release. Staging and production workflows must be dispatched from
`main`.

## Cloud environments

Chatticus has three named environments for the thin-turn front door:
**development**, **staging**, and **production**. All three live in the one
production AWS account (`us-east-1`, profile `chatticus-production`): one
account, three environments. Acceptance tests always
pass `--environment` for one of those names. Run them from a logged-in
developer or agent shell, not from GitHub Actions.

| Branch | Cloud environment | Trigger | CDK stack |
| --- | --- | --- | --- |
| `develop` | development | push to `develop`, or `workflow_dispatch` | `ChatticusThinTurnDevelopment` |
| `main` (release) | staging | `workflow_dispatch` only | `ChatticusThinTurnStaging` |
| `main` (release) | production | `workflow_dispatch` only | `ChatticusThinTurnProduction` |

Only the development deploy workflows trigger on push. The staging and
production deploy workflows (`deploy-{controlplane,web,thinturn,auth}-{staging,production}.yml`)
are `workflow_dispatch` only: a push or merge to `main` never deploys
anything. A structural test in `infra/test/deploy-workflows.test.ts` fails if
a workflow bound to the `staging` or `production` GitHub environment regains
a push, pull_request, schedule or workflow_run trigger. Every environment
deploys through `infra/deploy-chatticus-dedicated-account.sh ENV STACK`; the
script refuses the legacy account. Development, staging and production are
separate environments that share one AWS account (the production account,
`us-east-1`): there is no separate development or staging account.
Production is already live there under the stack names it was deployed with
(`ChatticusSnapshots`, `ChatticusComputers`, `ChatticusAccountDeploy`, ...) and
keeps them: renaming a live stack would replace its resources. Development and
staging carry the environment in their ids (`ChatticusSnapshotsDevelopment`,
`ChatticusComputersStaging`, and so on), so the three never collide; each
environment's deploy role also denies the other two environments' stacks,
parameters and tagged resources. See `docs/PROMOTE_TO_MAIN.md` section 11.

`main` has no branch protection and the GitHub `staging` and `production`
environments have no required reviewers, by decision of the owner
(2026-10-15): friction-free, no protection. The safety is that deploys are
`workflow_dispatch` only and each environment's deployment branch policy
limits deploys to `main`. These are repository settings the owner controls;
agents do not change them. Only a staging-proven release goes to production.
"Deploy this" from a human
therefore means: get the work merged (`develop` for development; the normal
`develop` -> `main` promotion PR for release), then dispatch the workflow for
the target environment and watch the run to completion. Do not run `cdk deploy`
by hand from a local shell with `aws login` unless CI cannot be used; the CI
path authenticates via OIDC (`configure-aws-credentials`), not a personal AWS
session.

One merge to `develop` starts five workflows: the four development deploys
and `Build computer image (development)`. GitHub keeps one running and one
pending run per concurrency group and cancels older pending runs, so a shared
group silently drops sibling workflows. Each of the five therefore has its own
group (`deploy-{auth,controlplane,thinturn,web}-development` and
`build-computer-image-development`) with `cancel-in-progress: false`: a
newer merge queues behind a running deploy, and only a pending run of the same
workflow can be replaced, always by a run for a later `develop` commit (each
deploy checks out `github.sha`). In development each stack is deployed by
exactly one workflow, the one it is named for (ControlPlane deploys
control-plane, Web deploys web, ThinTurn deploys thin-turn, Auth deploys auth);
a guard in `infra/test/deploy-workflows.test.ts` enforces it. Nothing imports
the thin-turn CloudFormation exports; control-plane and web only read thin-turn
SSM parameters at deploy time, so the workflows need no mutual ordering beyond
the one-time first deploy of thin-turn of an environment. Staging and production
still chain control-plane, web and thin-turn inside each manual workflow.
`infra/deploy-chatticus-dedicated-account.sh` still waits for its target stack
to leave `*_IN_PROGRESS`, synthesizes once, and retries `cdk deploy` (up to five
attempts, each after another bounded wait) only when the output matches the
named list `OVERLAPPING_DEPLOY_MESSAGE_PATTERNS` (stack "is in ... IN_PROGRESS
state and can not be updated", "Cannot delete ChangeSet in status
CREATE_IN_PROGRESS", a ChangeSet "already exists", ConcurrentModificationException,
"concurrent update"), which is how two overlapping deploys of one stack
surface; every other failure exits at once. The image build does not wait for
the Lambda deploys; the image tag promotion order is owned by chatticus-d88a0f.
Staging and production keep one group each, since they are manual dispatches.
A cancelled development run is now a defect to investigate, not routine.

The integration-test principal (`CHATTICUS_INTEGRATION_TEST_ALLOWED_ROLE_ARN`)
is enabled in development and staging, where acceptance runs need it, and never
in production: the script refuses it there and no production workflow passes it.

Snapshots, Computers, zones and certificates are per environment:
production keeps the unsuffixed `ChatticusSnapshots`, `ChatticusComputers`,
`ChatticusEnvironmentZones` and `ChatticusEnvironmentCertificates`; development
and staging have the `Development` and `Staging` suffixed copies in the same
account. Only `ChatticusBudgets` is account-level (one copy, owned by
production; the deploy script refuses it for development and staging), and the
account's GitHub OIDC provider is created by production's
`ChatticusAccountDeploy` and imported by the development and staging deploy
stacks. Never `cdk deploy --all`. Never destroy the snapshots or computers
stacks of any environment.

**The computer image tag flips only after the server side is verified.** The
`ChatticusComputersDevelopment` owner task definition runs the ECR tag `dev`
(staging runs `staging` and production `production`, each in its own repository;
the staging and production promote workflows are not built yet). The build
workflow (`build-computer-image-development.yml`) pushes only the immutable
`sha-<commit>` tag and never moves `dev`. `dev` moves only through the
`promote-computer-image-development.yml` workflow (`workflow_dispatch`, input
`commit`), which refuses unless the latest ControlPlane and ThinTurn development
deploys of that commit succeeded, and prints the previous digest. Roll back with
`aws ecr put-image --image-tag dev` and the previous digest's manifest
(`aws ecr batch-get-image --image-ids imageDigest=<previous>`); the exact
commands are in `docs/COMPUTER_IMAGE_PROMOTION.md`. Never push `:dev` by hand.
Moto enforces no IAM, so a new S3 key shape or DynamoDB partition a role touches
ships only with a row in `conversation/src/gateway/role-access-manifest.json`
that the synthesized policy allows (`docs/ROLE_ACCESS_GUARD.md`); after a deploy
an operator can run `npx tsx conversation/bin/simulate-role-access.ts
--environment development` (read-only).

## Local desk configuration (`AGENTS.local.md`)

When present at the repo root, agents **must** consult `AGENTS.local.md`
for machine-specific notes: per-environment API base URLs
(`CHATTICUS_*_BASE_URL`), CloudFront distribution domains before DNS
propagates, AWS account id, and similar deploy-local values. Copy
[`AGENTS.local.md.example`](AGENTS.local.md.example) to `AGENTS.local.md`.
That file is **gitignored and must never be committed**. If it is missing,
resolve URLs from SSM or CloudFormation with `aws login`, or ask the
human — do not paste account-specific URLs into committed docs.
**AWS account ids, member-account ids, billing emails, and other desk
account facts belong only in `AGENTS.local.md`.** Do not put them in
`project/wiki` (the wiki is git history). Write runbooks with placeholders
(`ANTHUS_ACCOUNT_ID`, `CUSTOMER_ACCOUNT_ID`) and tell the reader to take
values from `AGENTS.local.md`.

## Pull request review

No human GitHub reviewer will show up. Review is done in this session with
**Composer 2.5** (and Bugbot when a branch diff should be checked) sub-agents.
Do not mark a PR ready and wait. Launch a reviewer against `develop`, treat
request-changes as blocking, and have a second agent apply fixes. Approval
from that loop is the merge gate, not a person on the PR.

## Independent review of risky changes

A pull request that touches a path in `.github/independent-review-paths.txt` (policy, tool gate, auth, IAM, deploy roles, workflows) fails the `Independent review` check until a separate reviewer thread comments `Independent review: pass <full head commit>`. When the check fails, ask the coordinator for a reviewer thread and wait for its comment. Never merge while the check is failing, and never write the pass comment on your own pull request. See `docs/INDEPENDENT_REVIEW.md`.

## Milestones

At every milestone, launch a **sub-agent** whose only job is Kanbus
bookkeeping. Comment on touched issues, keep statuses current, and create
issues for significant new work. The README no longer carries a status
section; do not add one. Do not fold that into the implementation
agent as an afterthought.
