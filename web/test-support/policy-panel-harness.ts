import { createInterface } from "node:readline";
import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { setIdTokenSourceForTests } from "../lib/api-auth";
import { fetchPolicyDenials } from "../lib/policy-denials-api";
import type { PolicyDenial } from "../lib/policy-denials";
import { PolicyPanelView, type PolicyPanelState } from "../components/workspace/PolicyPanelView";
import { textOfMarkup } from "./html-test-elements";

(globalThis as { React?: typeof React }).React = React;

const organization = { tenantId: "anthus", userId: "ryan" } as Parameters<typeof fetchPolicyDenials>[0];

let role: "owner" | "member" = "owner";
let answerStatus = 200;
let answerDenials: PolicyDenial[] = [];
let state: PolicyPanelState = { status: "loading" };
const requestedUrls: string[] = [];

setIdTokenSourceForTests(async () => "harness-token");
globalThis.fetch = (async (input: RequestInfo | URL) => {
  requestedUrls.push(String(input));
  return new Response(JSON.stringify({ denials: answerDenials }), { status: answerStatus, headers: { "Content-Type": "application/json" } });
}) as typeof fetch;

type Command =
  | { op: "configure"; role: "owner" | "member"; status: number; denials: PolicyDenial[] }
  | { op: "load" }
  | { op: "state" };

async function handle(command: Command): Promise<unknown> {
  switch (command.op) {
    case "configure":
      role = command.role;
      answerStatus = command.status;
      answerDenials = command.denials;
      return null;
    case "load":
      state = { status: "loading" };
      try {
        state = { status: "ready", denials: await fetchPolicyDenials(organization) };
      } catch (error) {
        state = { status: "failed", message: error instanceof Error ? error.message : String(error) };
      }
      return null;
    case "state": {
      const html = renderToStaticMarkup(createElement(PolicyPanelView, { state, role, onRetry: () => undefined }));
      return { text: textOfMarkup(html), requestedUrls };
    }
    default:
      throw new Error(`unknown op ${(command as { op: string }).op}`);
  }
}

const lines = createInterface({ input: process.stdin });
let queue: Promise<void> = Promise.resolve();
lines.on("line", (line) => {
  queue = queue.then(async () => {
    let reply: Record<string, unknown>;
    try {
      reply = { ok: true, result: await handle(JSON.parse(line) as Command) };
    } catch (error) {
      reply = { ok: false, error: error instanceof Error ? (error.stack ?? error.message) : String(error) };
    }
    process.stdout.write(`${JSON.stringify(reply)}\n`);
  });
});
lines.on("close", () => process.exit(0));
