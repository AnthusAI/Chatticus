# Dogwood live authorizer inside the Pi tool gate

Throwaway spike for Kanbus story chatticus-3f6f14. Run with `npm install && node run-spike.cjs`.
Measured on a cloud development container with Node 22 and `@aws/dogwood-wasm` 1.2.0.

## Result: go

| Question | Measurement |
| --- | --- |
| Module load | 31 ms for the 10.4 MB wasm module (3.2 MB gzipped) |
| Authorizer construction (lower one policy and schema) | 69 ms |
| Decision latency with history up to 5,000 events | p50 90 microseconds, p99 417 microseconds, worst 6.3 ms |
| Rebuilding from history | 200 events replay in 20 ms, about 0.1 ms per event |
| Memory | 162 MB resident after 5,000 events and three authorizers (the package documents about 1.6 KB per event) |
| Temporal rule | A forbid of `tool.send_email` after `tool.read_workspace` within one hour allowed the send before the read and denied it after, with the determining rule index |
| Fail closed | An unknown action, a backwards timestamp and a wrong typed field each threw or denied with errors |
| Rebuild keeps history | A new authorizer fed the stored events decides identically |

## What this means for the build

1. The authorizer is cheap enough to decide every tool call in process. The cost that matters is construction at cold start, about 100 ms, paid once per execution environment.
2. History is rebuilt by replaying stored events, so the stored history must be bounded. Dropping events older than 24 hours matches Dogwood's default maximum window and keeps rebuilds near tens of milliseconds.
3. A thrown call is no decision, so the gate treats it as a deny. A wrong typed field is a denial that carries errors, so the gate must build input fields from the tool schema with the same types the action schema declares.
4. Event timestamps are seconds and must not go backwards within one authorizer.
5. The package reads its wasm file next to its own script with `__dirname`, which does not survive bundling into one ESM file. Lambda bundling must install it as an external node module and load it with `createRequire`.

## Not measured

Cold start inside a real Lambda and inside the computer container, and takeover between owners, need AWS and a computer. Cloud development threads have no AWS keys, so those run during rollout through Ryan's Mac. The design already makes takeover safe: the history is a stored document that the new owner replays.
