## [0.55.0](https://github.com/AnthusAI/Chatticus/compare/v0.54.0...v0.55.0) (2026-12-26)

### Features

* accept Pi Roam style plugin.json with a chatticus.json sidecar for panel plugins ([0f62f16](https://github.com/AnthusAI/Chatticus/commit/0f62f16bb84729ab2374f022cd0e34d54a4c1733))

## [0.54.0](https://github.com/AnthusAI/Chatticus/compare/v0.53.0...v0.54.0) (2026-12-12)

### Features

* Board tab picker with project boards and read-only bot boards (phase 4a) ([#633](https://github.com/AnthusAI/Chatticus/issues/633)) ([6752d02](https://github.com/AnthusAI/Chatticus/commit/6752d0243298c2e4000b2f5acebe3edbb5601e45))

## [0.53.0](https://github.com/AnthusAI/Chatticus/compare/v0.52.0...v0.53.0) (2026-12-08)

### Features

* export hosted conversation server core ([36ce4ce](https://github.com/AnthusAI/Chatticus/commit/36ce4ce03cffaa119e719c51ba0811993a523a3d))
* export Papyrus hosted chat runtime ([db862e3](https://github.com/AnthusAI/Chatticus/commit/db862e386119f97922cf303fd00ef0505d86a08a))
* export reusable chat client and React surface ([f94ece3](https://github.com/AnthusAI/Chatticus/commit/f94ece3f132a9b3b563f42c35dc8c74921de68de))
* expose computerless shared chat worker ([6d69520](https://github.com/AnthusAI/Chatticus/commit/6d69520e0665640553d54dd423d4e391f63db36a))
* expose hosted private conversation composition ([6e9a4e9](https://github.com/AnthusAI/Chatticus/commit/6e9a4e99c9420fb65a3f56e7042f6b1a712a4e02))
* log Pi events and the harness's live task and submission state when a turn stalls ([34c00de](https://github.com/AnthusAI/Chatticus/commit/34c00de79858975f72c8d75b215e6a4d70e1595f))
* mail ingress infrastructure in CDK, development only (M1.7) ([#643](https://github.com/AnthusAI/Chatticus/issues/643)) ([1a93ab7](https://github.com/AnthusAI/Chatticus/commit/1a93ab73a696a49440bb4f1cc27b3ad0d4e6a13e))
* members CLI sets the mail handle, binds email channels and links identities ([769a335](https://github.com/AnthusAI/Chatticus/commit/769a335f12b4612a79792758d95512a21748ce8f))
* share idempotent message admission client ([4df840c](https://github.com/AnthusAI/Chatticus/commit/4df840c612e21a4eb420f1b64112e48098c55c57))

### Bug Fixes

* a model error while a steering message is queued fails the turn with the error instead of waiting ([657ddcd](https://github.com/AnthusAI/Chatticus/commit/657ddcd5337cc148a7860a793b77e7e4e2c65c96))
* end a turn whose model request goes silent and log what a yielding attempt waited on ([f749b3f](https://github.com/AnthusAI/Chatticus/commit/f749b3f7900c218873f495ab3aa6c464523cc0e3))
* fence idempotent turn admission recovery ([4633ac8](https://github.com/AnthusAI/Chatticus/commit/4633ac88ac6ef9bc1ef7a80760ef8a3de45ccc87))
* harden inbound email parsing: ambiguous From forms, quoted attribute text, bidi attachment names, index after admission (chatticus-db3ce1) ([#647](https://github.com/AnthusAI/Chatticus/issues/647)) ([2595dd4](https://github.com/AnthusAI/Chatticus/commit/2595dd428a1cfbd6147e3929e46850d2edc5a910))
* mail workflow deploys the ingress stack before waiting for the exports the mail stack imports ([f9d6c54](https://github.com/AnthusAI/Chatticus/commit/f9d6c548956481a296a4514401b0e42cf7cc5433))
* package compiled hosted chat runtime exports ([77690cc](https://github.com/AnthusAI/Chatticus/commit/77690cc80b83a37a532e954a60ed76ae48b7bfa1))
* reconcile uncertain turn admission and recovery ([2d669be](https://github.com/AnthusAI/Chatticus/commit/2d669be2d4da04ea0b96181d95c3f198e56cf474))
* scope embedded message idempotency ([44e9e0d](https://github.com/AnthusAI/Chatticus/commit/44e9e0db74f147ba86bd71252e9a2ac1fe98db98))
* secure turn reads and recover message reservations ([a396239](https://github.com/AnthusAI/Chatticus/commit/a396239d48c4daba7f9ad6f972cee3947040a4d9))
* SES receipt rule matches organization subdomains ([089f917](https://github.com/AnthusAI/Chatticus/commit/089f91792497bc3502417361f9ceb35b1f5548e8))

## [0.52.0](https://github.com/AnthusAI/Chatticus/compare/v0.51.0...v0.52.0) (2026-10-24)

### Features

* account-level management-event audit trail, ChatticusAuditTrail (chatticus-b5ddda) ([#625](https://github.com/AnthusAI/Chatticus/issues/625)) ([29658dd](https://github.com/AnthusAI/Chatticus/commit/29658dded7852fa3f37c131ff74b01d6e09eb0c5))
* bot board service, provisioning and board tool (chatticus-c5f14c phase 2a) ([#628](https://github.com/AnthusAI/Chatticus/issues/628)) ([dec820d](https://github.com/AnthusAI/Chatticus/commit/dec820dbf4e56af7378c43aa44131ed6a7c9bb05))
* deploy Kanbus's board service in the development control plane stack, nothing calls it yet (chatticus-c5f14c) ([#624](https://github.com/AnthusAI/Chatticus/issues/624)) ([cd10609](https://github.com/AnthusAI/Chatticus/commit/cd10609c485f1baeac3307d8d39eadb8b141a17b))
* front door routes for a bot's board and a live board acceptance check (chatticus-c5f14c phase 2b) ([#632](https://github.com/AnthusAI/Chatticus/issues/632)) ([7663a8e](https://github.com/AnthusAI/Chatticus/commit/7663a8e4c880fae55459c23073620f9b65b0a083))
* operator key and model gateway signing key move to SSM SecureString, created by infrastructure code (chatticus-a170754a) ([6d90b90](https://github.com/AnthusAI/Chatticus/commit/6d90b90e1618d5476ff1e015cde208cb4ecdcf46))

### Bug Fixes

* a board response without a Kanbus error code is no longer reported as card not found ([#629](https://github.com/AnthusAI/Chatticus/issues/629)) ([ff2f61c](https://github.com/AnthusAI/Chatticus/commit/ff2f61c5c7ab0e64aaed09e1df1a73f62eb7f48d))
* make real_web_workspace browser scenarios deterministic (chatticus-4ffd0d) ([#626](https://github.com/AnthusAI/Chatticus/issues/626)) ([352b97a](https://github.com/AnthusAI/Chatticus/commit/352b97a9c7948a9656459bb56bc153f6a723237c))

## [0.51.0](https://github.com/AnthusAI/Chatticus/compare/v0.50.0...v0.51.0) (2026-10-20)

### Features

* Board panel renders with the Kanbus project's own component (@kanbus/ui) ([#618](https://github.com/AnthusAI/Chatticus/issues/618)) ([4678ed5](https://github.com/AnthusAI/Chatticus/commit/4678ed59070f5a4f096eb67baad1c7326c9f19f2))
* Kanbus board panel (first workspace plugin) ([#615](https://github.com/AnthusAI/Chatticus/issues/615)) ([b731f93](https://github.com/AnthusAI/Chatticus/commit/b731f9369e8d3425e987f12902b80ff28f06c944))

## [0.50.0](https://github.com/AnthusAI/Chatticus/compare/v0.49.0...v0.50.0) (2026-10-19)

### Features

* the daily rollup reads unreadable days again and accepts a date (self-healing spend meter) ([#608](https://github.com/AnthusAI/Chatticus/issues/608)) ([74b21a6](https://github.com/AnthusAI/Chatticus/commit/74b21a682026d30782e618dbdab9b4bc4fee38d2))

## [0.49.0](https://github.com/AnthusAI/Chatticus/compare/v0.48.1...v0.49.0) (2026-10-18)

### Features

* **infra:** GitHub OIDC integration test role for the development acceptance smoke test ([#598](https://github.com/AnthusAI/Chatticus/issues/598)) ([51402ab](https://github.com/AnthusAI/Chatticus/commit/51402ab99db62fc84ff1f0813abfd3d648427d68))
* **spend:** start every organization at a 50 dollar monthly spend ceiling ([#594](https://github.com/AnthusAI/Chatticus/issues/594)) ([3c2ed84](https://github.com/AnthusAI/Chatticus/commit/3c2ed840125b216d06227db50aa442d4da4915ee))

## [0.48.1](https://github.com/AnthusAI/Chatticus/compare/v0.48.0...v0.48.1) (2026-10-17)

### Bug Fixes

* **web:** full-height workspace on iPad Safari, and resizable sidebar and panel ([#590](https://github.com/AnthusAI/Chatticus/issues/590)) ([87a7de9](https://github.com/AnthusAI/Chatticus/commit/87a7de982b99a73e635fb24db8cb46a3110c8077))

## [0.48.0](https://github.com/AnthusAI/Chatticus/compare/v0.47.0...v0.48.0) (2026-10-16)

### Features

* **web:** flat workspace with a panel plugin host and per-reply usage (chatticus-29602c) ([#587](https://github.com/AnthusAI/Chatticus/issues/587)) ([70679de](https://github.com/AnthusAI/Chatticus/commit/70679dea3bad932293860bc12b17f0ae3350297a))

### Bug Fixes

* an unreadable spend day no longer pauses a hosted organization's computer for the month (chatticus-9ac621) ([#588](https://github.com/AnthusAI/Chatticus/issues/588)) ([b96ae20](https://github.com/AnthusAI/Chatticus/commit/b96ae20404cc4ad2e667b96a125ee33b5313ec45))

## [0.47.0](https://github.com/AnthusAI/Chatticus/compare/v0.46.0...v0.47.0) (2026-10-16)

### Features

* CloudWatch alarms and an alarm topic for every environment's control plane ([#583](https://github.com/AnthusAI/Chatticus/issues/583)) ([c6b858a](https://github.com/AnthusAI/Chatticus/commit/c6b858a41924cc429207aec11f56226741ad1162))
* platform-hosted organizations are metered from recorded computer runtime (chatticus-26f253, chatticus-9ac621) ([#586](https://github.com/AnthusAI/Chatticus/issues/586)) ([155d0a4](https://github.com/AnthusAI/Chatticus/commit/155d0a45a7f12d4c262e298a8759f24fae0bc543))

## [0.46.0](https://github.com/AnthusAI/Chatticus/compare/v0.45.0...v0.46.0) (2026-10-15)

### Features

* organizations created in the app are enabled and hosted in the deployment account ([#580](https://github.com/AnthusAI/Chatticus/issues/580)) ([6eaba7e](https://github.com/AnthusAI/Chatticus/commit/6eaba7e2637f2f6a73868d6f9b3e57c62f374c84))
* staging and production signup is invitation_only until the owner opens it ([#581](https://github.com/AnthusAI/Chatticus/issues/581)) ([4108aff](https://github.com/AnthusAI/Chatticus/commit/4108affa7e42cca7a04d0e88bb07cf53cf39eb91))

## [0.45.0](https://github.com/AnthusAI/Chatticus/compare/v0.44.0...v0.45.0) (2026-10-15)

### Features

* point the management zone apex and www at the marketing distribution in the production account ([73a14df](https://github.com/AnthusAI/Chatticus/commit/73a14df6136c0f55e39b7167c0e55a3de4693ee0))

### Bug Fixes

* publish DMARC policy without a report address ([#573](https://github.com/AnthusAI/Chatticus/issues/573)) ([34884a1](https://github.com/AnthusAI/Chatticus/commit/34884a157c2b0ec0f4ec957eb7ee381dc48f9d54))

## [0.44.0](https://github.com/AnthusAI/Chatticus/compare/v0.43.1...v0.44.0) (2026-10-15)

### Features

* a hosted organization whose tenant cost tag is not active reads as error, not zero ([#372](https://github.com/AnthusAI/Chatticus/issues/372)) ([79a23a8](https://github.com/AnthusAI/Chatticus/commit/79a23a85863923db4064a2916c9c01b4de2b4bdc))
* an owner raises the monthly AWS spend ceiling from the workspace ([#374](https://github.com/AnthusAI/Chatticus/issues/374)) ([5b9f2d4](https://github.com/AnthusAI/Chatticus/commit/5b9f2d41df764beee125b81044ed097f769ac9d0))
* authenticated operator enable/suspend/reinstate API ([#304](https://github.com/AnthusAI/Chatticus/issues/304)) ([1205297](https://github.com/AnthusAI/Chatticus/commit/1205297819f20bf937bec6c5c87ef02ab2c77ac4))
* **auth:** the STS relay logs why it fails, without secrets (TS-52) ([#454](https://github.com/AnthusAI/Chatticus/issues/454)) ([36d2759](https://github.com/AnthusAI/Chatticus/commit/36d2759281a730b5c675f669899fc7ee6d810086))
* **behavior:** per-task run_terminal via human grant replace ([#335](https://github.com/AnthusAI/Chatticus/issues/335)) ([6df2334](https://github.com/AnthusAI/Chatticus/commit/6df2334a706af9ebbfde3a2f7c0da9d737570af8))
* broker renews supervisor credentials and caps every credential at the hard lifetime (chatticus-76131c) ([#554](https://github.com/AnthusAI/Chatticus/issues/554)) ([680fc50](https://github.com/AnthusAI/Chatticus/commit/680fc50cff71691ee77fcb64d6aac3aed26cf7d6))
* build the real Chatticus workspace ([#346](https://github.com/AnthusAI/Chatticus/issues/346)) ([1485029](https://github.com/AnthusAI/Chatticus/commit/1485029c89e2e736d8a9ec864f0b048a723f2fc0))
* complete model-call metering: compaction, gateway observations and reconciliation, voice records (chatticus-10e4ad) ([#539](https://github.com/AnthusAI/Chatticus/issues/539)) ([22c9541](https://github.com/AnthusAI/Chatticus/commit/22c954167eb05a6978f8ad0d992e107e6b084221))
* **computer:** add a C toolchain (build-essential) to the computer image ([#495](https://github.com/AnthusAI/Chatticus/issues/495)) ([d06c2d5](https://github.com/AnthusAI/Chatticus/commit/d06c2d5a7c0da300590b722ed9edf268825dd782))
* **computer:** container owner entry point and unprivileged shell (TS-66) ([#478](https://github.com/AnthusAI/Chatticus/issues/478)) ([4864814](https://github.com/AnthusAI/Chatticus/commit/48648144b60065b0ed40555149973bd47df1a41b))
* **computer:** every bot gets the workspace tools and a Pi-style edit_workspace by default ([#473](https://github.com/AnthusAI/Chatticus/issues/473)) ([7fa2bf2](https://github.com/AnthusAI/Chatticus/commit/7fa2bf236a8a8d7de4f58fe7accb4e644493fa56))
* **computer:** host worker boot, loop, disk lifecycle and Chromium executor in TypeScript (TS-34) ([#438](https://github.com/AnthusAI/Chatticus/issues/438)) ([35fc208](https://github.com/AnthusAI/Chatticus/commit/35fc208ff317382110e247562026770318a750bf))
* **computer:** Node container image with the bundled host worker and snapshot programs (TS-35) ([#439](https://github.com/AnthusAI/Chatticus/issues/439)) ([716bbe7](https://github.com/AnthusAI/Chatticus/commit/716bbe733f9402aab8e897fb622a9ddd44cc714e))
* **computer:** slim image without Chromium, browser becomes an optional capability (TS-64) ([#472](https://github.com/AnthusAI/Chatticus/issues/472)) ([4319eb3](https://github.com/AnthusAI/Chatticus/commit/4319eb3b05a3723e083700635687bb57c5721905))
* **conversation:** black-box acceptance client pieces (TS-04, demo_cli stays on behave) ([#407](https://github.com/AnthusAI/Chatticus/issues/407)) ([00d3f1b](https://github.com/AnthusAI/Chatticus/commit/00d3f1bbb88fa0b595bb8850396455389d7df06e))
* **conversation:** bots, channels and roster ([#416](https://github.com/AnthusAI/Chatticus/issues/416)) ([d71c22b](https://github.com/AnthusAI/Chatticus/commit/d71c22b780cebf61a47e206c1483146267eb93ca))
* **conversation:** channel log, mailbox, read-only session reads and merged listing (TS-15) ([#410](https://github.com/AnthusAI/Chatticus/issues/410)) ([f1a71b6](https://github.com/AnthusAI/Chatticus/commit/f1a71b6df61f1560dde56966601ec13ae19936fc))
* **conversation:** cognito verifier and principal resolution ([#404](https://github.com/AnthusAI/Chatticus/issues/404)) ([cc0991c](https://github.com/AnthusAI/Chatticus/commit/cc0991c93762d26186d8e69e388a2f002cf9b766))
* **conversation:** computer owner core, run Pi's own tools in the computer (TS-65) ([#476](https://github.com/AnthusAI/Chatticus/issues/476)) ([65f8955](https://github.com/AnthusAI/Chatticus/commit/65f8955dd551ae78c004e9a3b7e479928c55e995))
* **conversation:** computerStarter ([#435](https://github.com/AnthusAI/Chatticus/issues/435)) ([d72021b](https://github.com/AnthusAI/Chatticus/commit/d72021b490f28af12709331513b340e91d5ec2b5))
* **conversation:** customer account provisioning and self-setup ([#432](https://github.com/AnthusAI/Chatticus/issues/432)) ([415d7d3](https://github.com/AnthusAI/Chatticus/commit/415d7d38cfa26ec82eda844673ec5cf14c70cecf))
* **conversation:** disk dirty tracking, the hydrate write guard and the live-writer lock (TS-48) ([#449](https://github.com/AnthusAI/Chatticus/issues/449)) ([4b9f6f1](https://github.com/AnthusAI/Chatticus/commit/4b9f6f179c9b5a5868e61ec7e9feb2327964ed31))
* **conversation:** host protocol: nine routes ([#434](https://github.com/AnthusAI/Chatticus/issues/434)) ([5c83ebe](https://github.com/AnthusAI/Chatticus/commit/5c83ebe8949b074e0e7a6b58ac925ff3506d1f16))
* **conversation:** host worker: workspace and terminal executors ([#437](https://github.com/AnthusAI/Chatticus/issues/437)) ([d5efb05](https://github.com/AnthusAI/Chatticus/commit/d5efb05dd6fefc853532bc00d316c960cccbf62f))
* **conversation:** HTTP skeleton: createApp, error mapping, invoke key, /health ([#409](https://github.com/AnthusAI/Chatticus/issues/409)) ([83588cf](https://github.com/AnthusAI/Chatticus/commit/83588cfe6e374d8041430856e82ccd9a34ee0d13))
* **conversation:** invitations, creation caps, signup mode, /me and create organization (TS-09) ([#414](https://github.com/AnthusAI/Chatticus/issues/414)) ([f882679](https://github.com/AnthusAI/Chatticus/commit/f8826797cb709ac350960d36cc6862abaeea063e))
* **conversation:** item keys and codecs for the frozen Messaging items (TS-02) ([#405](https://github.com/AnthusAI/Chatticus/issues/405)) ([90f855b](https://github.com/AnthusAI/Chatticus/commit/90f855b5653c6503e8eb4cdecd2b6d3f5d0a3608))
* **conversation:** members CLI and first-org seed; members_cli and first_org_seed on cucumber-js (TS-12) ([#418](https://github.com/AnthusAI/Chatticus/issues/418)) ([d7b03f9](https://github.com/AnthusAI/Chatticus/commit/d7b03f9ce81d58bef9b5e2a045fe9f5114d7307f))
* **conversation:** message admission and listing ([#419](https://github.com/AnthusAI/Chatticus/issues/419)) ([78a5da1](https://github.com/AnthusAI/Chatticus/commit/78a5da12486ad9b536a7e7da767d5e7f0760c868))
* **conversation:** model gateway, session token and scoped storage policy (TS-67) ([#479](https://github.com/AnthusAI/Chatticus/issues/479)) ([e628b75](https://github.com/AnthusAI/Chatticus/commit/e628b75bf4c716057d1bb56bb8bef36446fc7bd6))
* **conversation:** operator and integration-test auth; operator_organization_api and integration_test_auth on cucumber-js (TS-10) ([#420](https://github.com/AnthusAI/Chatticus/issues/420)) ([c137a88](https://github.com/AnthusAI/Chatticus/commit/c137a88880a1e641d1adf843d56d29874b6f85cc)), closes [#419](https://github.com/AnthusAI/Chatticus/issues/419)
* **conversation:** organizations, membership and identity kernel; organizations.feature on cucumber-js (TS-08) ([#411](https://github.com/AnthusAI/Chatticus/issues/411)) ([846381d](https://github.com/AnthusAI/Chatticus/commit/846381d00d400d1b6c5bca747dc2c3a7a7a05c1c))
* **conversation:** pi session factory and fence allocation (TS-13) ([#408](https://github.com/AnthusAI/Chatticus/issues/408)) ([96021a9](https://github.com/AnthusAI/Chatticus/commit/96021a997b45ac951e701131ae694562877b9ece))
* **conversation:** policy kernel A ([#413](https://github.com/AnthusAI/Chatticus/issues/413)) ([76e1b63](https://github.com/AnthusAI/Chatticus/commit/76e1b63640a4523a47e0cc1ab2ffa8f85f1e7597))
* **conversation:** policy kernel B with durable approvals ([#415](https://github.com/AnthusAI/Chatticus/issues/415)) ([32b3ac4](https://github.com/AnthusAI/Chatticus/commit/32b3ac4c5de10fe385a740b60bdd929fde78b19e))
* **conversation:** probes and recovery (TS-20) ([#424](https://github.com/AnthusAI/Chatticus/issues/424)) ([fdc1d44](https://github.com/AnthusAI/Chatticus/commit/fdc1d443a2c9530b975222aa58a56baaf663d7cc))
* **conversation:** prototype: Hono SSE on a Function URL ([#403](https://github.com/AnthusAI/Chatticus/issues/403)) ([94e0587](https://github.com/AnthusAI/Chatticus/commit/94e0587461df7e95f625517906f01bbaac5d5b6f))
* **conversation:** reconcile a stale computer record when its host is lost (TS-58) ([#462](https://github.com/AnthusAI/Chatticus/issues/462)) ([a19fb1b](https://github.com/AnthusAI/Chatticus/commit/a19fb1b839516ef5869e1fa376e36ff27b3d31d5))
* **conversation:** slice 1, cucumber-js foundation and the budget jobs in TypeScript ([#400](https://github.com/AnthusAI/Chatticus/issues/400)) ([77f30c0](https://github.com/AnthusAI/Chatticus/commit/77f30c0003c02396988f801030f277f5b6a680cb))
* **conversation:** snapshot library ([#412](https://github.com/AnthusAI/Chatticus/issues/412)) ([ae516fd](https://github.com/AnthusAI/Chatticus/commit/ae516fdfa7f89c8675ea178f26e83d27b801ac2a))
* **conversation:** spend ceiling (TS-11) ([#426](https://github.com/AnthusAI/Chatticus/issues/426)) ([9e39e46](https://github.com/AnthusAI/Chatticus/commit/9e39e46013374b949b63ea7d5168bf124e94f9dd))
* **conversation:** starter owner runtime with owner-bound gateway token, scoped credentials and owner disk lifecycle (TS-68 code half) ([#481](https://github.com/AnthusAI/Chatticus/issues/481)) ([8ed6f8e](https://github.com/AnthusAI/Chatticus/commit/8ed6f8e7b5320c545a163d869b5b925e45831e1e))
* **conversation:** tasks domain and the Pi task tool; three task features on cucumber-js (TS-23) ([#429](https://github.com/AnthusAI/Chatticus/issues/429)) ([8c46b86](https://github.com/AnthusAI/Chatticus/commit/8c46b8663e30efb1a9b39fe005daccfde15b1394))
* **conversation:** the black-box acceptance smoke test, and the STS relay host fix (TS-50, TS-52) ([#453](https://github.com/AnthusAI/Chatticus/issues/453)) ([17e2e5b](https://github.com/AnthusAI/Chatticus/commit/17e2e5b53134bf1ef1fd039a4e528d9e27810eef))
* **conversation:** the computer record, durable actions and lookup-or-park tools; eleven features on cucumber-js (TS-29) ([#433](https://github.com/AnthusAI/Chatticus/issues/433)) ([6cf6aa9](https://github.com/AnthusAI/Chatticus/commit/6cf6aa963a687ddb81b1f4d71a33e7a843c45cf1))
* **conversation:** the orphan sweeper and session snapshot objects (TS-37) ([#430](https://github.com/AnthusAI/Chatticus/issues/430)) ([73abd38](https://github.com/AnthusAI/Chatticus/commit/73abd382e2811286f81eb4b81df9681a27247506))
* **conversation:** the turn executor on Pi sessions (TS-18) ([#422](https://github.com/AnthusAI/Chatticus/issues/422)) ([1a06282](https://github.com/AnthusAI/Chatticus/commit/1a0628265abaa0ca40101c905337114cecd2d9d6))
* **conversation:** the turn SSE stream route (TS-19) ([#423](https://github.com/AnthusAI/Chatticus/issues/423)) ([8b88e21](https://github.com/AnthusAI/Chatticus/commit/8b88e21e28f5258bf0cc75fe4d5acb649e486c3f))
* **conversation:** transcript migration tool (copy, latest-turns, delta, verify, write gate) ([#431](https://github.com/AnthusAI/Chatticus/issues/431)) ([73c491c](https://github.com/AnthusAI/Chatticus/commit/73c491cb6ca41413a4005efaf4b9416a95de4987))
* **conversation:** TS-41 production DynamoDB MessagingStore, shared contract suite, rate-limit decision in domain code ([#417](https://github.com/AnthusAI/Chatticus/issues/417)) ([2af68a7](https://github.com/AnthusAI/Chatticus/commit/2af68a7817c5b0d1296b232a8f9d569450a46f36))
* **conversation:** turn control record and turn routes ([#421](https://github.com/AnthusAI/Chatticus/issues/421)) ([d8792f3](https://github.com/AnthusAI/Chatticus/commit/d8792f39c0a3889456b96859223e2951fd5a3754))
* **conversation:** turn grants and the Pi tool gate (TS-26) ([#428](https://github.com/AnthusAI/Chatticus/issues/428)) ([98beb39](https://github.com/AnthusAI/Chatticus/commit/98beb39b99e715f17061657568b8022671775638))
* **conversation:** voice understanding and voice messages route (TS-22) ([#425](https://github.com/AnthusAI/Chatticus/issues/425)) ([0770808](https://github.com/AnthusAI/Chatticus/commit/0770808ffd710581160608ad40e1e8fdf3abe019))
* **conversation:** worker registry and credentials ([#427](https://github.com/AnthusAI/Chatticus/issues/427)) ([ab1838f](https://github.com/AnthusAI/Chatticus/commit/ab1838f3bf90c76a67b504620d3dda9e1a544300))
* **conversation:** workspace CI gates: dry-run gate and manifest checks (rename deferred) ([#402](https://github.com/AnthusAI/Chatticus/issues/402)) ([9c9fcd4](https://github.com/AnthusAI/Chatticus/commit/9c9fcd422cedf98580e3370f52171654669670c5))
* **conversation:** World v2 for the cucumber-js scenarios (TS-03) ([#406](https://github.com/AnthusAI/Chatticus/issues/406)) ([23ba13a](https://github.com/AnthusAI/Chatticus/commit/23ba13a98779f7ea4b54e300ca170f13ccb1fb97))
* derive the owner drain from the issued credentials and size the lifetime for eight hours (chatticus-9adfdf) ([#553](https://github.com/AnthusAI/Chatticus/issues/553)) ([d661b06](https://github.com/AnthusAI/Chatticus/commit/d661b065042cb4bb7167c14a95c53492d4cf3c29))
* development-only broker fault switch with four gates and CDK assertions (chatticus-4f3fcc) ([#558](https://github.com/AnthusAI/Chatticus/issues/558)) ([c090c4a](https://github.com/AnthusAI/Chatticus/commit/c090c4a21b859583a1062335e956ee54f08d6385))
* **flip:** FrontDoor reads the shared key secrets at runtime, migration pre-flight, verified marker and day-14 purge (TS-40a) ([#452](https://github.com/AnthusAI/Chatticus/issues/452)) ([3e99963](https://github.com/AnthusAI/Chatticus/commit/3e999637b106e15971690a03061872831f9e476e))
* **front-door:** compose the real app in the FrontDoor Lambda (TS-51) ([#450](https://github.com/AnthusAI/Chatticus/issues/450)) ([5c357be](https://github.com/AnthusAI/Chatticus/commit/5c357be0299912674bfd6f03c1d231011c7dd0bd))
* **front-door:** seed the integration-test organization on cold start when integration auth is configured (TS-52) ([#456](https://github.com/AnthusAI/Chatticus/issues/456)) ([d225720](https://github.com/AnthusAI/Chatticus/commit/d2257202fdcd1b3e464b3e79ad05a30011e77770))
* **infra,conversation:** point CloudFront /api* at the ControlPlane FrontDoor; enable the migration write gate (TS-40b) ([#457](https://github.com/AnthusAI/Chatticus/issues/457)) ([6e34336](https://github.com/AnthusAI/Chatticus/commit/6e3433662a81ae185419252b660f1356604f4365))
* **infra:** build one environment's stacks for its own dedicated account ([#378](https://github.com/AnthusAI/Chatticus/issues/378)) ([9739d69](https://github.com/AnthusAI/Chatticus/commit/9739d693b07672105108b3c831ceada3a89e4625))
* **infra:** delegate develop.chattic.us and auth-develop.chattic.us to the development account ([#379](https://github.com/AnthusAI/Chatticus/issues/379)) ([c6b4ce8](https://github.com/AnthusAI/Chatticus/commit/c6b4ce8e36c6cb52d00fb293f3b0d14969fe8fa8))
* **infra:** delete the Python compute from the ThinTurn stack; it stays as the data and budget stack (TS-40c, PR 2) ([#465](https://github.com/AnthusAI/Chatticus/issues/465)) ([7173900](https://github.com/AnthusAI/Chatticus/commit/7173900c7bc23b7d275de945d724792238296b3e))
* **infra:** deploy ChatticusControlPlane to development and wire ComputerStarter to ECS ([1541eff](https://github.com/AnthusAI/Chatticus/commit/1541eff3c696de66e3455af069575e0269b13c5d))
* **infra:** GitHub OIDC provider and deploy role for a dedicated environment account ([#375](https://github.com/AnthusAI/Chatticus/issues/375)) ([a667f6d](https://github.com/AnthusAI/Chatticus/commit/a667f6dbc45234b9e282c143ddcb0895ae6be462))
* **infra:** owner task definition, scoped role and gateway signing key for the Pi handoff (TS-68) ([#482](https://github.com/AnthusAI/Chatticus/issues/482)) ([b8ba72a](https://github.com/AnthusAI/Chatticus/commit/b8ba72a3be9fb1d731cdae13e511864af8ff1924))
* **infra:** the chattic.us hosted zone as a CDK stack in the management account ([#376](https://github.com/AnthusAI/Chatticus/issues/376)) ([f38954f](https://github.com/AnthusAI/Chatticus/commit/f38954f234056a64745ea7ec6021e17c6c53dece))
* **infra:** the dormant TypeScript control plane stack, unrouted in development (TS-36) ([#436](https://github.com/AnthusAI/Chatticus/issues/436)) ([43a5da7](https://github.com/AnthusAI/Chatticus/commit/43a5da71e813bde01254044d954fcad37f4e3261))
* integration-test sessions of members may write and reveal live files (L24) ([#532](https://github.com/AnthusAI/Chatticus/issues/532)) ([05e4613](https://github.com/AnthusAI/Chatticus/commit/05e46139412b187e18ad5501c33990d8419ec94c))
* marketing SES DKIM, DMARC and ACM validation records in the management zone ([#569](https://github.com/AnthusAI/Chatticus/issues/569)) ([638a090](https://github.com/AnthusAI/Chatticus/commit/638a090d9f4d283b916df6b93839ccefe5fff7c1))
* organization computer launches in customer AWS account ([#306](https://github.com/AnthusAI/Chatticus/issues/306)) ([870a35c](https://github.com/AnthusAI/Chatticus/commit/870a35ca6bbfe016273b3475a5c136a4e5e87844))
* owner credential renewal contract code, the foundation (chatticus-881c41) ([#552](https://github.com/AnthusAI/Chatticus/issues/552)) ([7da1a67](https://github.com/AnthusAI/Chatticus/commit/7da1a6784cf90ba67c32a7c86243001e7b305a1a))
* **owner:** browser tools answer unavailable at once, losing owner leaves the computer alone, one-owner serialization proven (TS-69) ([#486](https://github.com/AnthusAI/Chatticus/issues/486)) ([d544d70](https://github.com/AnthusAI/Chatticus/commit/d544d70bebbde5e4e229c525d8ec7f9068bd75c1))
* pause computer work at monthly AWS spend ceiling (6a9e97) ([#338](https://github.com/AnthusAI/Chatticus/issues/338)) ([2e2bbd2](https://github.com/AnthusAI/Chatticus/commit/2e2bbd25057b8acd7ae65020736ac3670c64790c))
* per-call cost records in the Pi session, ledger projected from them (chatticus-49aa88) ([#538](https://github.com/AnthusAI/Chatticus/issues/538)) ([273a1fe](https://github.com/AnthusAI/Chatticus/commit/273a1febd9d26481cc8394482f8ff926ce32c97f))
* POST /host/owner/credentials renews supervisor and turn credentials (chatticus-726d46) ([#555](https://github.com/AnthusAI/Chatticus/issues/555)) ([bc009df](https://github.com/AnthusAI/Chatticus/commit/bc009df1e36f5b71a1cecf49e757ccb0d8b1d151))
* read a customer organization's spend from its own AWS account ([#371](https://github.com/AnthusAI/Chatticus/issues/371)) ([1699e50](https://github.com/AnthusAI/Chatticus/commit/1699e50925c6f8d97300667e77facf49dc19321b))
* read-only HTTP cost API over the cost index (chatticus-09bef0) ([#541](https://github.com/AnthusAI/Chatticus/issues/541)) ([a471fa0](https://github.com/AnthusAI/Chatticus/commit/a471fa074ce8ee7019d1f11a119e1ba5df6578ff))
* rich turn events with tool arguments, results, thinking and computer state ([#507](https://github.com/AnthusAI/Chatticus/issues/507)) ([269ca27](https://github.com/AnthusAI/Chatticus/commit/269ca2742e506b14c7bd2cb845846f9617b9844b))
* structured log lines for the Pi owner path (chatticus-6d905d, chatticus-e14693) ([#490](https://github.com/AnthusAI/Chatticus/issues/490)) ([97a5e90](https://github.com/AnthusAI/Chatticus/commit/97a5e90c6b61fec06b27799c54304f326264e53a))
* supervisor renews its credentials in place, swaps them atomically and stops before they expire (chatticus-bab38c) ([#556](https://github.com/AnthusAI/Chatticus/issues/556)) ([f5f36f9](https://github.com/AnthusAI/Chatticus/commit/f5f36f9531459627e5258b293c896f471a2d939f))
* tag every stack and computer task with application, environment, installation and tenant ([#373](https://github.com/AnthusAI/Chatticus/issues/373)) ([58ada6a](https://github.com/AnthusAI/Chatticus/commit/58ada6aacd8726f5114dec93b3a07dce8046b04e))
* the per-turn child reads its credentials from the supervisor socket and holds none (chatticus-d1211a) ([#557](https://github.com/AnthusAI/Chatticus/issues/557)) ([0518832](https://github.com/AnthusAI/Chatticus/commit/05188320aac42f5004a5835b23b54b3b8eed193d))
* versioned price book with cache rates, long-context tiers and per-call pricing (chatticus-8c72b3) ([#537](https://github.com/AnthusAI/Chatticus/issues/537)) ([9490e74](https://github.com/AnthusAI/Chatticus/commit/9490e74e003eb6319a5dc60a6116ab4f03631e5e))
* **voice:** no wake word, an understand-the-user step, audible speech diagnostics ([#392](https://github.com/AnthusAI/Chatticus/issues/392)) ([e9a1396](https://github.com/AnthusAI/Chatticus/commit/e9a1396135ac3cde4364483f494dd20621ee565d))
* **web:** Costs tab, conversation cost chip and per-message cost markers (chatticus-f65e89) ([#542](https://github.com/AnthusAI/Chatticus/issues/542)) ([4dbb045](https://github.com/AnthusAI/Chatticus/commit/4dbb045db87ab6e30a5af476c8345c46a09ee20f))
* **web:** keep a failed turn visible with its reason and a Retry ([#388](https://github.com/AnthusAI/Chatticus/issues/388)) ([8942c30](https://github.com/AnthusAI/Chatticus/commit/8942c30139a8f6ab793e0f6500ea3aa9e017900f))
* **web:** let a human revoke turn authority mid-turn ([#353](https://github.com/AnthusAI/Chatticus/issues/353)) ([ac9398a](https://github.com/AnthusAI/Chatticus/commit/ac9398a73804d0dc66103999eecc4954caa388d3))
* **web:** port web voice, real workspace and google sign-out features to cucumber-js (TS-46) ([#446](https://github.com/AnthusAI/Chatticus/issues/446)) ([d1b8beb](https://github.com/AnthusAI/Chatticus/commit/d1b8beb7a03269a545476cec93d5068e8173b52f))
* **web:** speak teammates' replies while listening ([#389](https://github.com/AnthusAI/Chatticus/issues/389)) ([997f50c](https://github.com/AnthusAI/Chatticus/commit/997f50c277a569d08f45e6d3d036c2e535fb6f6c))
* **web:** spike assistant-ui ExternalStoreRuntime in workspace chat ([3b3675b](https://github.com/AnthusAI/Chatticus/commit/3b3675b2033d72317306a57d80f0a30951bef63f))
* **web:** talk to teammates by voice in the workspace ([#385](https://github.com/AnthusAI/Chatticus/issues/385)) ([daa3252](https://github.com/AnthusAI/Chatticus/commit/daa3252c71c5e77cfd0625a89fc164eccbd27b08))
* **web:** working indicator, tool call cards and computer phase in the chat ([#508](https://github.com/AnthusAI/Chatticus/issues/508)) ([8f1a6cd](https://github.com/AnthusAI/Chatticus/commit/8f1a6cdef4b2b4ca9563f4dc40945f820e7c5a2c))
* **web:** workspace UI to replace active turn grant ([#333](https://github.com/AnthusAI/Chatticus/issues/333)) ([c159667](https://github.com/AnthusAI/Chatticus/commit/c159667b6fad4260c44090368f0b5690fd92732b))

### Bug Fixes

* **acceptance:** keep the /api prefix of the base URL ([#459](https://github.com/AnthusAI/Chatticus/issues/459)) ([05e5a90](https://github.com/AnthusAI/Chatticus/commit/05e5a90dec5a1e7b33bb42e7c47800c989d6bf83))
* an owner that reports the computer stopped ends its host start lease so the next start job starts at once ([#498](https://github.com/AnthusAI/Chatticus/issues/498)) ([0d79afe](https://github.com/AnthusAI/Chatticus/commit/0d79afe801250d327ecd972bcd626228f7fa0a9c))
* **api:** do not report a parked turn as a stalled stream ([#364](https://github.com/AnthusAI/Chatticus/issues/364)) ([36d5e02](https://github.com/AnthusAI/Chatticus/commit/36d5e02fb799cf8926e3aa2e74f604ca122af7ff)), closes [#363](https://github.com/AnthusAI/Chatticus/issues/363)
* **api:** heartbeat, idle backoff, and a give-up point for turn streams ([#363](https://github.com/AnthusAI/Chatticus/issues/363)) ([66696f8](https://github.com/AnthusAI/Chatticus/commit/66696f8a827cb39d3500e6fd3136501c18c2de0b))
* **auth:** the STS proof travels in x-chatticus-sts-authorization (TS-52) ([#455](https://github.com/AnthusAI/Chatticus/issues/455)) ([90ba9cf](https://github.com/AnthusAI/Chatticus/commit/90ba9cfc1ff74237a95de0a1a0283dee57baefbd))
* bootstrapless customer ChatticusComputers template ([#313](https://github.com/AnthusAI/Chatticus/issues/313)) ([62ed84a](https://github.com/AnthusAI/Chatticus/commit/62ed84aa2d15213bb59a538c48bf6221c39b5382))
* **computer:** a stopped computer has no live host, so a parked turn starts one at once (TS-70) ([#475](https://github.com/AnthusAI/Chatticus/issues/475)) ([5e9456c](https://github.com/AnthusAI/Chatticus/commit/5e9456c2942f19d7ee35ed4311d09497092a148c))
* **computer:** keep the starter out of the owner bundle and guard the image bundle (TS-55) ([#491](https://github.com/AnthusAI/Chatticus/issues/491)) ([248edca](https://github.com/AnthusAI/Chatticus/commit/248edcaaf8822f788e41f6441958ef4a3da0199d))
* **computer:** starter gets front door URL and invoke key, integration org gets account id, host heartbeats ([#460](https://github.com/AnthusAI/Chatticus/issues/460)) ([b7d3ede](https://github.com/AnthusAI/Chatticus/commit/b7d3edee62f6c2d8832703bfae976dbcf4455b07))
* **conversation,infra:** the FrontDoor cold-starts without integration-test parameters; dev-only allowed role (TS-51 follow-up) ([#451](https://github.com/AnthusAI/Chatticus/issues/451)) ([cb56cf7](https://github.com/AnthusAI/Chatticus/commit/cb56cf7e4cd28be555bbf2696c40d95302e8460c))
* **conversation:** cover every owner request in the owner session policy and prove it by recording (TS-68) ([#485](https://github.com/AnthusAI/Chatticus/issues/485)) ([a8ead52](https://github.com/AnthusAI/Chatticus/commit/a8ead52daa46b3e9cf133c66788fde26256d2a7c))
* **conversation:** let the owner session policy allow conditional transactions and batch reads (TS-68) ([#484](https://github.com/AnthusAI/Chatticus/issues/484)) ([cfc5501](https://github.com/AnthusAI/Chatticus/commit/cfc55014320ca81539dabe22e0a6afa6b3cdc756))
* **conversation:** retry transient DynamoDB conflicts in the turn control store (TS-60) ([#469](https://github.com/AnthusAI/Chatticus/issues/469)) ([8c7c544](https://github.com/AnthusAI/Chatticus/commit/8c7c5448c2a6d6d15b371ce7b875cd5f8d63244a))
* **conversation:** run bot turns on gpt-5-nano with low reasoning so the computer tools get used ([#499](https://github.com/AnthusAI/Chatticus/issues/499)) ([13c0195](https://github.com/AnthusAI/Chatticus/commit/13c0195109de16a1ec6e4d14001d36900540eb7f))
* **conversation:** run the computer tools of one message sequentially so every parallel call journals its result (TS-71) ([#477](https://github.com/AnthusAI/Chatticus/issues/477)) ([2fc0031](https://github.com/AnthusAI/Chatticus/commit/2fc0031d8b3cfc86aa76fffe818704616eb27a7a))
* **conversation:** tell the bot what its computer has and to try a command before refusing ([#496](https://github.com/AnthusAI/Chatticus/issues/496)) ([f7aaa98](https://github.com/AnthusAI/Chatticus/commit/f7aaa98b2e4d7a72c4b25f85ea934491cf1eae8a))
* **conversation:** the host re-gates run_terminal before executing (TS-45) ([#443](https://github.com/AnthusAI/Chatticus/issues/443)) ([164c0bb](https://github.com/AnthusAI/Chatticus/commit/164c0bbbcf01fb4596077f6ef90433b4b060455b))
* count each model call once on the vendor ledger (chatticus-26d316) ([#535](https://github.com/AnthusAI/Chatticus/issues/535)) ([2c0da4e](https://github.com/AnthusAI/Chatticus/commit/2c0da4eb65176c6861f77af8484cc482d8290bb6))
* **customer-role:** IAM for ChatticusComputers CreateStack rollback ([#314](https://github.com/AnthusAI/Chatticus/issues/314)) ([991540d](https://github.com/AnthusAI/Chatticus/commit/991540dbae85c7d2e378a3b25f4dadc8a35bc2d6))
* exclude Behave test-support from Next.js typecheck ([#342](https://github.com/AnthusAI/Chatticus/issues/342)) ([b1f9262](https://github.com/AnthusAI/Chatticus/commit/b1f9262ff248223b7ebc2676d61af7b93d59aa14))
* **infra:** deploy consumers before producers and queue per-environment deploys ([#458](https://github.com/AnthusAI/Chatticus/issues/458)) ([7af47e6](https://github.com/AnthusAI/Chatticus/commit/7af47e6b96b2a56c292b462fd5405229c3bc2ee5))
* **infra:** deploy the daily budget rollup with every ThinTurn deploy ([#369](https://github.com/AnthusAI/Chatticus/issues/369)) ([0872119](https://github.com/AnthusAI/Chatticus/commit/0872119ecf2a62412c99f7d58a191b5cf93ba4aa))
* **infra:** make the rollup schedule depend on its schedule group ([#370](https://github.com/AnthusAI/Chatticus/issues/370)) ([b622a8c](https://github.com/AnthusAI/Chatticus/commit/b622a8c34dbf492f777e03b423c3f8771e42e0a8))
* **infra:** retry cdk deploy when a sibling workflow starts updating the stack (chatticus-36012d) ([#545](https://github.com/AnthusAI/Chatticus/issues/545)) ([e861435](https://github.com/AnthusAI/Chatticus/commit/e861435327f55d5f0c1a50daf0af560e22fd2428))
* **infra:** starter-only ECS wiring for ControlPlane, no host task role grants ([#442](https://github.com/AnthusAI/Chatticus/issues/442)) ([e7ccc45](https://github.com/AnthusAI/Chatticus/commit/e7ccc451ee83648d3964ded8687c1937bc8ce097))
* let the Front Door list the snapshot bucket so a missing overlay key reads as 404 ([#531](https://github.com/AnthusAI/Chatticus/issues/531)) ([17df763](https://github.com/AnthusAI/Chatticus/commit/17df76333165055f3ba6661f30b9e138984caee4))
* listing a channel with no session reads without creating it ([#509](https://github.com/AnthusAI/Chatticus/issues/509)) ([c324713](https://github.com/AnthusAI/Chatticus/commit/c3247133126926298a35236afe52d4afbe044905))
* **messaging:** paginate DynamoDB list_messages and related queries ([6a3be63](https://github.com/AnthusAI/Chatticus/commit/6a3be637e11282ed2d9b8ed7ead0b4e1695da253))
* overlay applier treats a helper permission denial as a conflict; probe prints the error message ([#530](https://github.com/AnthusAI/Chatticus/issues/530)) ([cca3a8d](https://github.com/AnthusAI/Chatticus/commit/cca3a8d5ecefb54f631e6cdb51ab4a0a43fbb800))
* owner file tools run as the unprivileged shell user; restore rejects unsafe pack entries ([#503](https://github.com/AnthusAI/Chatticus/issues/503)) ([0163ae5](https://github.com/AnthusAI/Chatticus/commit/0163ae5281ca41192add281b494e3f87297fd15c))
* refuse a browser-gated turn past the spend ceiling instead of parking it ([#365](https://github.com/AnthusAI/Chatticus/issues/365)) ([2f97a81](https://github.com/AnthusAI/Chatticus/commit/2f97a81146df56ed43f6b5d447c265aa25465bf4))
* **release:** pin conventionalcommits preset to 9.3.1 to match conventional-changelog-writer 8 ([#568](https://github.com/AnthusAI/Chatticus/issues/568)) ([a2cd2c6](https://github.com/AnthusAI/Chatticus/commit/a2cd2c63494b54d472edb9c1fcc4e46816da0986))
* set writable HOME and npm cache for web CDK docker bundling ([#340](https://github.com/AnthusAI/Chatticus/issues/340)) ([ead82b7](https://github.com/AnthusAI/Chatticus/commit/ead82b7831551e8ae64037c1d3be83f8b1cc5871))
* **snapshot:** deterministic pack so an unchanged disk is not republished (TS-59) ([#461](https://github.com/AnthusAI/Chatticus/issues/461)) ([006673b](https://github.com/AnthusAI/Chatticus/commit/006673bb98e10c8893d58dcae46be4aab9fd7263))
* start the next computer owner when the previous one reports stopped ([#497](https://github.com/AnthusAI/Chatticus/issues/497)) ([47ef534](https://github.com/AnthusAI/Chatticus/commit/47ef534b36d9c8a0e32371e802b6b90b14e3a29e))
* the container check accepts a closed or reset connection as no answer from the socket (chatticus-d1211a) ([#559](https://github.com/AnthusAI/Chatticus/issues/559)) ([bd800c9](https://github.com/AnthusAI/Chatticus/commit/bd800c953426985deb3e32a184332d296368dd1a))
* **voice:** a heard line is never silently lost ([#398](https://github.com/AnthusAI/Chatticus/issues/398)) ([4329286](https://github.com/AnthusAI/Chatticus/commit/432928605519fd8edb3f7a5f05052b371fae0835))
* **voice:** button reflects real capture state; AudioLines icon ([#393](https://github.com/AnthusAI/Chatticus/issues/393)) ([fdaba19](https://github.com/AnthusAI/Chatticus/commit/fdaba192e9a5e75ab37b47300adab58eaee6bea1))
* **voice:** do not resume capture or end speech early while a reply is spoken ([#396](https://github.com/AnthusAI/Chatticus/issues/396)) ([53d7631](https://github.com/AnthusAI/Chatticus/commit/53d76313fa00df84a79fc68c674e97ae040ae17d))
* **voice:** keep listening through spoken replies, with self-verifying capture recovery ([#397](https://github.com/AnthusAI/Chatticus/issues/397)) ([37749b2](https://github.com/AnthusAI/Chatticus/commit/37749b286e900c9b47ef13e5d635216cfe49b73d))
* **voice:** say Listening only once the model and microphone are ready ([#470](https://github.com/AnthusAI/Chatticus/issues/470)) ([e355a7a](https://github.com/AnthusAI/Chatticus/commit/e355a7a6280cc108c13843510da96ecb959f8ec0))
* **web:** a reloaded /me must not reload the whole workspace ([#377](https://github.com/AnthusAI/Chatticus/issues/377)) ([4cb28e7](https://github.com/AnthusAI/Chatticus/commit/4cb28e7414550e1da7d311e98b993be886c8e291))
* **web:** bounded reconnect on stream socket drop ([6a6aa29](https://github.com/AnthusAI/Chatticus/commit/6a6aa295a965eac723322d26dad3f76757532a48))
* **web:** mount the turn grant panel in the workspace inspector ([#359](https://github.com/AnthusAI/Chatticus/issues/359)) ([8cd1690](https://github.com/AnthusAI/Chatticus/commit/8cd1690623ff9cbe83392a3fb07852cb8bcf25fd))
* **web:** render thread timestamps and prevent duplicate reconciliation bot response ([#355](https://github.com/AnthusAI/Chatticus/issues/355)) ([a9c9200](https://github.com/AnthusAI/Chatticus/commit/a9c9200cd83398ab22a541f117e33222093b5e60))
* **web:** renew silently instead of throwing when the stored token expired ([#358](https://github.com/AnthusAI/Chatticus/issues/358)) ([7315099](https://github.com/AnthusAI/Chatticus/commit/7315099327518d94e12f507c14d0b950e79f896a))
* **web:** restore the spend-ceiling banner dropped by the workspace rewrite ([#368](https://github.com/AnthusAI/Chatticus/issues/368)) ([f54ec39](https://github.com/AnthusAI/Chatticus/commit/f54ec39337591bb3e10c81082a0a3edaec49f807)), closes [#338](https://github.com/AnthusAI/Chatticus/issues/338) [#346](https://github.com/AnthusAI/Chatticus/issues/346)
* **web:** retain composer send button and restore viewport autoscroll ([#356](https://github.com/AnthusAI/Chatticus/issues/356)) ([e4c60ee](https://github.com/AnthusAI/Chatticus/commit/e4c60ee035cec81f6d257869488fc65bed37c6e7))
* **web:** self-host fonts via fontsource so the build needs no network (chatticus-dc040f) ([#492](https://github.com/AnthusAI/Chatticus/issues/492)) ([52486ef](https://github.com/AnthusAI/Chatticus/commit/52486efd1edfc7ee7f7c75168e8d56d6ab65192c))
* **web:** stop the send control from discarding messages silently ([#360](https://github.com/AnthusAI/Chatticus/issues/360)) ([53b4238](https://github.com/AnthusAI/Chatticus/commit/53b42386dc447bfab7eb8801d06366175edf13c1))
* **worker:** gpt-5-nano and fail a turn at once on a permanent model provider error ([#386](https://github.com/AnthusAI/Chatticus/issues/386), [#387](https://github.com/AnthusAI/Chatticus/issues/387)) ([b108cb3](https://github.com/AnthusAI/Chatticus/commit/b108cb3da80c635f3f9c6b14db54be5bf9955211))
