import { createInterface } from "node:readline";
import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { reduceTurnActivity } from "../lib/turn-activity";
import { TurnActivityBody } from "../../chat/react/TurnActivityView";
import { textOfMarkup } from "./html-test-elements";

(globalThis as { React?: typeof React }).React = React;

type Command = { op: "render"; tool: string; ok: boolean; output: string };

function handle(command: Command): unknown {
  const events = [
    { kind: "tool.call", seq: 1, turn_id: "t", call_id: "call-1", tool: command.tool, summary: `Use ${command.tool}` },
    { kind: "tool.result", seq: 2, turn_id: "t", call_id: "call-1", tool: command.tool, ok: command.ok, output: command.output },
  ];
  const activity = reduceTurnActivity(events as Parameters<typeof reduceTurnActivity>[0]);
  const html = renderToStaticMarkup(createElement(TurnActivityBody, { activity }));
  return { text: textOfMarkup(html) };
}

const lines = createInterface({ input: process.stdin });
lines.on("line", (line) => {
  let reply: Record<string, unknown>;
  try {
    reply = { ok: true, result: handle(JSON.parse(line) as Command) };
  } catch (error) {
    reply = { ok: false, error: error instanceof Error ? (error.stack ?? error.message) : String(error) };
  }
  process.stdout.write(`${JSON.stringify(reply)}\n`);
});
lines.on("close", () => process.exit(0));
