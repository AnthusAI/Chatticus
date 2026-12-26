"use client";

import { useCallback, useEffect, useState } from "react";

import type { ActiveOrg } from "@/lib/membership-state";
import { fetchPolicyDenials } from "@/lib/policy-denials-api";
import { PolicyPanelView, type PolicyPanelState } from "./PolicyPanelView";

type Props = {
  org: ActiveOrg;
  role: "owner" | "member";
  /** True while the Policy tab is the selected tab; the log is read each time it becomes visible. */
  active: boolean;
};

export function PolicyPanel({ org, role, active }: Props) {
  const [state, setState] = useState<PolicyPanelState>({ status: "loading" });

  const load = useCallback(async () => {
    setState({ status: "loading" });
    try {
      setState({ status: "ready", denials: await fetchPolicyDenials(org) });
    } catch (error) {
      setState({ status: "failed", message: error instanceof Error ? error.message : "The policy log could not be read." });
    }
  }, [org]);

  useEffect(() => {
    if (active) void load();
  }, [active, load]);

  return <PolicyPanelView state={state} role={role} onRetry={() => void load()} />;
}
