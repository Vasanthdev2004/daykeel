"use client";

import { useRef, useState } from "react";
import { Button } from "@/shell/components/ui/button";
import { Card } from "@/shell/components/ui/card";
import { Kpis } from "@/visuals/charts/Kpis";
import {
  localDay,
  previewAction,
  type FinanceAction,
} from "../lib/agent-actions";
import { formatAmount } from "../lib/currencies";
import type { Scenario } from "../lib/scenarios";
import { dateLabel } from "../lib/transactions";
import { useWork } from "./context";

/** A stress test previews its result only. It can open as a copy, but it
 * can't change the open plan. */
export type StressTest = {
  name: string;
  copy?: (patch: Partial<Scenario>, name: string) => void;
};

export function AgentProposal({
  action,
  question,
  onDone,
  test,
}: {
  action: FinanceAction;
  question: string;
  onDone: (summary: string, approved: boolean) => void;
  test?: StressTest;
}) {
  const { l, p, f, accountName, setLedger, edit, notify } = useWork();
  const [today] = useState(localDay);
  const handled = useRef<FinanceAction | null>(null);
  const proposal = previewAction(l, p, action, question, today);
  if ("error" in proposal)
    return (
      <Card title="A detail needs checking">
        <p className="text-sm text-muted-foreground">
          {proposal.error} Nothing changed.
        </p>
        <div className="mt-3 flex justify-end">
          <Button
            size="sm"
            variant="outline"
            onClick={() => onDone("Dismissed. No change made.", false)}
          >
            Dismiss
          </Button>
        </div>
      </Card>
    );
  const after = proposal.forecast;
  const copy = test?.copy;
  const patch = proposal.planPatch;
  const money = (n: bigint) => formatAmount(n, l.accountCurrency);
  const when = (day: number) =>
    l.space === "Personal" ? dateLabel(day, true) : "Mar " + day;
  function decide(approve: boolean) {
    if (handled.current === action || "error" in proposal) return;
    if (test && approve) return;
    if (approve && localDay() !== today) {
      notify("The date changed. Ask again to review the new date.");
      return;
    }
    handled.current = action;
    if (!approve) {
      onDone("Rejected. No change made.", false);
      return;
    }
    const patch = proposal.ledgerPatch;
    const rows = patch?.transactions;
    const applied = rows
      ? setLedger({
          transactions: [
            ...rows.slice(0, -1),
            { ...rows[rows.length - 1], id: crypto.randomUUID() },
          ],
        })
      : patch
        ? setLedger(patch)
        : edit(proposal.planPatch);
    if (applied === false) {
      handled.current = null;
      return;
    }
    onDone(proposal.summary + " " + proposal.detail, true);
  }

  return (
    <Card
      title={proposal.title}
      badge={
        test ? "Stress test" : proposal.ledgerPatch ? "Ledger" : "Simulation"
      }
    >
      <div className="space-y-3">
        <div>
          <p className="text-sm font-medium tabular-nums wrap-anywhere">
            {proposal.detail}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {l.space === "Personal" ? accountName : l.space} ·{" "}
            {l.accountCurrency} ·{" "}
            {test
              ? "Preview only. Your plan stays as it is."
              : proposal.ledgerPatch
                ? "Updates this account across decisions."
                : "Changes this plan only."}
          </p>
        </div>
        {after.blocked ? (
          <p className="text-sm text-muted-foreground">
            Forecast unavailable until you add a rate for {after.blocked.label}{" "}
            ({after.blocked.currency}).
          </p>
        ) : (
          <Kpis
            items={[
              {
                label: "Projected low",
                value: money(after.lowest.balance),
                hint: when(after.lowest.day),
                tone: after.breach ? "bad" : "good",
              },
              {
                label: "Closing balance",
                value: money(after.final),
                hint:
                  !f.blocked && f.final !== after.final
                    ? "Was " + money(f.final)
                    : undefined,
              },
            ]}
          />
        )}
        {!after.blocked && after.breach && (
          <p className="text-xs text-muted-foreground">
            First below reserve on {when(after.breach.day)} · maximum shortfall{" "}
            {money(after.gap)}
          </p>
        )}
        {test ? (
          <div className="flex flex-wrap justify-end gap-2 border-t border-border/60 pt-3">
            <Button
              size="sm"
              variant={copy && patch ? "outline" : "default"}
              onClick={() => onDone("", false)}
            >
              Keep current plan
            </Button>
            {copy && patch && (
              <Button size="sm" onClick={() => copy(patch, test.name)}>
                Try in a copy
              </Button>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap justify-end gap-2 border-t border-border/60 pt-3">
            <Button size="sm" variant="outline" onClick={() => decide(false)}>
              Reject
            </Button>
            <Button size="sm" onClick={() => decide(true)}>
              Approve change
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}
