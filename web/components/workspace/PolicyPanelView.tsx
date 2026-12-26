import type { PolicyDenial } from "@/lib/policy-denials";
import { denialHeadline, whatTheRuleSays } from "@/lib/policy-denials";

export type PolicyPanelState =
  | { status: "loading" }
  | { status: "failed"; message: string }
  | { status: "ready"; denials: readonly PolicyDenial[] };

type Props = {
  state: PolicyPanelState;
  role: "owner" | "member";
  onRetry: () => void;
};

function timeLabel(isoTime: string): string {
  return new Date(isoTime).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export function PolicyPanelView({ state, role, onRetry }: Props) {
  const scopeSentence = role === "owner" ? "Every call the policy has refused in the last 30 days." : "The calls the policy refused on your behalf in the last 30 days.";
  return (
    <section aria-label="Policy" className="space-y-3">
      <div className="px-1">
        <h3 className="text-sm font-bold">Refused calls</h3>
        <p className="mt-1 text-xs text-surface-foreground/55">{scopeSentence}</p>
      </div>
      {state.status === "loading" ? <p className="rounded-2xl bg-surface p-4 text-xs text-surface-foreground/55">Loading the policy log.</p> : null}
      {state.status === "failed" ? (
        <div className="rounded-2xl bg-surface p-4 text-xs">
          <p>{state.message}</p>
          <button type="button" onClick={onRetry} className="mt-3 min-h-11 rounded-full bg-surface-raised px-4 font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cobalt">
            Try again
          </button>
        </div>
      ) : null}
      {state.status === "ready" && state.denials.length === 0 ? (
        <p className="rounded-2xl bg-surface p-4 text-xs text-surface-foreground/55">Nothing has been refused. The policy is not in anyone&apos;s way.</p>
      ) : null}
      {state.status === "ready" ? (
        <ul className="grid gap-2">
          {state.denials.map((denial) => (
            <li key={denial.denial_id} className="rounded-2xl bg-surface p-4">
              <p className="text-sm font-semibold leading-5">{denialHeadline(denial)}</p>
              <p className="mt-1 text-xs text-surface-foreground/70">{whatTheRuleSays(denial)}</p>
              <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 font-mono text-[0.65rem] text-surface-foreground/50">
                {denial.rule_identifiers.map((identifier) => <span key={identifier}>{identifier}</span>)}
                <span>#{denial.channel_id}</span>
                <span>{timeLabel(denial.occurred_at)}</span>
              </p>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
