const loadStart = process.hrtime.bigint();
const dw = require("@aws/dogwood-wasm");
const loadMs = Number(process.hrtime.bigint() - loadStart) / 1e6;

const actionSchema = `namespace Tactus {
  entity Agent; entity Procedure;
  action "tool.read_workspace" appliesTo { principal: [Agent], resource: [Procedure], context: { input: { path: String } } };
  action "tool.send_email" appliesTo { principal: [Agent], resource: [Procedure], context: { input: { recipient: String } } };
}`;
const policy = `permit(principal, action, resource);
@id("no_send_after_read")
forbid(principal, action == Tactus::Action::"tool.send_email", resource)
when temporal { formerly within 1h Tactus::Action::"tool.read_workspace"::request{ input.path: _ } };`;

function event(action, input, timestamp) {
  return {
    action, kind: "request", timestamp,
    principal: { type: "Tactus::Agent", id: "bot" },
    resource: { type: "Tactus::Procedure", id: "turn" },
    logged: { input }, context: { input },
    entities: [{ type: "Tactus::Agent", id: "bot" }, { type: "Tactus::Procedure", id: "turn" }],
  };
}
const report = {};
try {
  const t0 = process.hrtime.bigint();
  const auth = new dw.DogwoodAuthorizer(policy, actionSchema);
  report.constructMs = Number(process.hrtime.bigint() - t0) / 1e6;
  report.loadMs = loadMs;
  report.actions = auth.actions;
  let ts = 1000;
  const before = auth.isAuthorized(event("Tactus::Action::tool.send_email", { recipient: "a@b.c" }, ts++));
  report.sendBeforeRead = before;
  auth.isAuthorized(event("Tactus::Action::tool.read_workspace", { path: "/workspace/x" }, ts++));
  const after = auth.isAuthorized(event("Tactus::Action::tool.send_email", { recipient: "a@b.c" }, ts++));
  report.sendAfterRead = after;
  const N = 5000;
  const durations = [];
  for (let i = 0; i < N; i++) {
    const s = process.hrtime.bigint();
    auth.isAuthorized(event("Tactus::Action::tool.read_workspace", { path: "/workspace/" + i }, ts++));
    durations.push(Number(process.hrtime.bigint() - s) / 1e3);
  }
  durations.sort((a, b) => a - b);
  report.decisionMicros = { p50: durations[N >> 1], p99: durations[Math.floor(N * 0.99)], max: durations[N - 1], firstHundredMax: Math.max(...durations.slice(0,100)) };
  report.memoryAfter5000EventsMB = process.memoryUsage().rss / 1048576;
  try { auth.isAuthorized(event("Tactus::Action::tool.nonexistent", {}, ts++)); report.unknownAction = "decided"; }
  catch (e) { report.unknownAction = "threw: " + (e.diagnostic?.message ?? e.message); }
  try { auth.isAuthorized(event("Tactus::Action::tool.read_workspace", {path: 5}, 1)); report.backwardsTimestamp = "decided"; }
  catch (e) { report.backwardsTimestamp = "threw: " + (e.diagnostic?.message ?? e.message); }
  try { auth.isAuthorized(event("Tactus::Action::tool.read_workspace", {path: 5}, ts++)); report.wrongType = "decided"; }
  catch (e) { report.wrongType = "threw: " + (e.diagnostic?.message ?? e.message); }
  const rebuildStart = process.hrtime.bigint();
  const rebuilt = new dw.DogwoodAuthorizer(policy, actionSchema);
  let rts = 5000;
  rebuilt.isAuthorized(event("Tactus::Action::tool.read_workspace", { path: "/x" }, rts++));
  const replayed = rebuilt.isAuthorized(event("Tactus::Action::tool.send_email", { recipient: "a@b.c" }, rts++));
  report.rebuildAndReplayOneEventMs = Number(process.hrtime.bigint() - rebuildStart) / 1e6;
  report.rebuildKeepsHistory = replayed;
  const replayN = 200;
  const rr = process.hrtime.bigint();
  const rebuilt2 = new dw.DogwoodAuthorizer(policy, actionSchema);
  for (let i = 0; i < replayN; i++) rebuilt2.isAuthorized(event("Tactus::Action::tool.read_workspace", { path: "/p" + i }, 9000 + i));
  report.rebuildFrom200EventsMs = Number(process.hrtime.bigint() - rr) / 1e6;
  auth.free(); rebuilt.free(); rebuilt2.free();
} catch (e) { report.fatal = String(e.diagnostic?.message ?? e); }
console.log(JSON.stringify(report, null, 2));
