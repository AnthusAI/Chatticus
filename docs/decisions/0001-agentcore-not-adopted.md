# Decision: do not adopt Amazon Bedrock AgentCore for turns or the computer

Status: decided 2026-12-10 (Ryan). Revisit conditions are at the end.

Two questions were asked: should chat turns run on AgentCore Runtime instead of Lambda, and should the computer run on AgentCore instead of Fargate. The answer to both is no for now. All AgentCore facts come from AWS documentation read on 2026-12-10; the computer-host numbers were measured in a throwaway spike.

## Question 1: turns on AgentCore Runtime instead of the TurnExecutor Lambda

Decision: keep turns on Lambda.

Reasoning:

- **Policy enforcement is gateway-only.** AgentCore Policy accepts Cedar, Dogwood and natural language, and Dogwood temporal rules (`formerly within`, `since within`, `count`, `sum`, windows up to 24 hours) work there. But enforcement happens at AgentCore Gateway, on tool calls routed through it. Chatticus tools (channel log, bot board, task tool, mailbox, computer tools) are in-process Pi tools behind `conversation/src/pi/gate.ts`, so AgentCore would never see them unless every tool became a Gateway call. Temporal history is keyed by a caller-supplied session id, and a temporal policy edit invalidates live sessions. Quotas: 20 temporal policies per engine, 3 temporal operators per policy. We could not confirm from the docs that a policy engine can be evaluated outside a Gateway or fed caller-supplied entities, which our user and organization relationship rules need.
- **Dogwood is portable.** The same Dogwood policy files run in-process through `@aws/dogwood-wasm` today and could later load at a Gateway if we front external tools with one. Adopting AgentCore is not needed to use Dogwood.
- **Cost is parity.** A 40 second turn at 1 GB costs about $0.0005 on Lambda (arm) and about $0.0006 on AgentCore (arm, $0.1276 per vCPU-hour and $0.0169 per GB-hour, CPU not billed while waiting on I/O, memory billed from ready to session end, plus platform overhead and any idle tail). Either way compute is a few percent of a turn's OpenAI token cost.
- **Migration cost is real.** The SQS-driven executor, the fence and takeover model, and the yield before the timeout logic are shaped around Lambda. A move needs a container and ECR pipeline in every environment, a dispatcher, new IAM, and a full rollout across development, staging and production.
- **Observability does not require the move.** AgentCore emits OpenTelemetry spans to CloudWatch, but its dashboard covers agents running on Runtime. The cheaper path is adding OpenTelemetry tracing to the Lambda.
- **What AgentCore would add:** turns up to an hour of streaming (against our 300 second Lambda setting plus the park-and-finish path), microVM isolation per session, user-pinned sessions. A nicety, not a blocker.

Cheaper moves instead: finish in-process Dogwood, add OpenTelemetry tracing to the TurnExecutor Lambda, right-size the Lambda from measured CPU use.

## Question 2: computer on AgentCore Runtime instead of Fargate

Decision: keep the computer on Fargate ARM64 (0.25 vCPU, 512 MiB, S3 snapshots).

A spike on 2026-12-10 ran a V2 arm64 runtime in chatticus-production us-east-1 with an Xvfb, Chromium, x11vnc and noVNC image. All spike resources were deleted afterward, with nothing tagged left behind.

| Measure | Result |
| --- | --- |
| Runtime create to ready | 213 s |
| Cold start of a new session | 3.8 to 4.0 s |
| Warm re-invoke | 0.9 to 1.0 s |
| Size granted by default | 2 vCPU, 8 GB, 9.8 GB root disk, /dev/shm 64 MB |
| First Chromium launch in a new session | 56 to 60 s (later launches 1.1 s); image files load lazily on first read |
| Session storage write | 50,000 files, 490 MB, in 16.7 s |
| Stop and resume | 12.4 s and 5.8 s, all files and checksums back, /tmp wiped |
| Session storage failures | hard links, FIFOs, unix sockets, xattr, fallocate, SQLite ("database is locked"); practical ceiling about 100k files |
| Session URL | per session, SigV4 required (unsigned gets 403, signed 200 in about 0.37 s) |
| noVNC over wss with SigV4 | works end to end; 1280x800, small updates about 50 ms |
| Outbound | internet, OpenAI and S3 via the role all reachable |
| Idle | background loop kept ticking for 9 minutes; the 15 minute idle kill was not waited out |

Reasoning:

- **Cold Chromium start.** About a minute for the first launch in every new session, against about 26 seconds total Fargate cold start today.
- **Storage cannot hold the browser profile.** SQLite fails on session storage, so Chromium History, Login Data and other databases break. Session storage is also preview, capped at 1 GB and about 100k files, and is wiped after 14 days idle and on every runtime version update. The browser profile and workspace would still have to live on local disk and be packed to and from S3, exactly as today, so AgentCore removes nothing.
- **Watch and takeover needs a signer.** A browser cannot sign the headers the session URL requires, so our front door or a Lambda would proxy and sign every noVNC connection.
- **Cost is not better by default.** At the default size, six 2-minute bursts a day with 15-minute idle tails cost about $0.28 a day ($8.40 a month) against $0.24 a day ($7.10 a month) for an always-on 0.25 vCPU Fargate task. A smaller size might cost $1.70 to $4.30 a month, but that is an estimate and Chromium at 1 GB is untested.
- **Upsides we noted:** non-browser cold start under 4 seconds, background processes keep running while idle, 8 hour sessions, larger machines when needed.

## Untested follow-ups, if anyone revisits this

1. A build warmup hook (`hooksConfiguration`) to pre-read the Chromium directory and remove the 56 to 60 second first launch.
2. Chromium on the smallest size (1 GB baseline, bursting to 1 vCPU and 4 GB) to confirm the lower cost estimate.
3. Waiting out the 15 minute idle kill to see what the owner loop experiences.
4. AgentCore Browser (managed browser with live view and takeover, sessions up to 8 hours). It does not cover our shell and workspace and the docs do not mention profile persistence, so it was not tested.

## Revisit when

- Session storage leaves preview and supports SQLite and larger sizes.
- The warmup hook removes the first-launch delay and a 1 GB size proves workable, making AgentCore cost-neutral with faster non-browser starts.
- We front external customer tools with a Gateway and want an enforcement point outside our code.
- Turns routinely need more than the park-and-finish path gives us.

## Constraints that applied

All AWS work ran through Ryan's Mac with the chatticus-production profile. Cloud sessions have no AWS keys.
