"use client";

import { useEffect, useRef, useState } from "react";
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
  const preview = useRef<HTMLElement>(null);
  // The same review can appear above a dial or below a long answer.
  // Reveal it once, without moving keyboard focus onto an approval.
  useEffect(() => {
    preview.current?.scrollIntoView({ block: "nearest" });
  }, [question]);
  const proposal = previewAction(l, p, action, question, today);
  if ("error" in proposal)
    return (
      <Card
        ref={preview}
        title="A detail needs checking"
        className="scroll-mt-16 scroll-mb-3"
        data-agent-proposal=""
      >
        <div className="flex flex-wrap items-center gap-3">
          <p className="min-w-40 flex-1 text-sm text-muted-foreground wrap-anywhere">
            {proposal.error} Nothing changed.
          </p>
          <Button
            size="sm-touch"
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
      ref={preview}
      title={proposal.title}
      data-agent-proposal=""
      className="scroll-mt-16 scroll-mb-3 [&_[data-slot=card-header]_h3]:whitespace-normal [&_[data-slot=card-header]_h3]:wrap-anywhere"
      badge={
        test ? "Stress test" : proposal.ledgerPatch ? "Ledger" : "Simulation"
      }
    >
      <div className="space-y-4 wrap-anywhere">
        <div>
          <p className="text-base font-medium tabular-nums">
            {proposal.detail}
          </p>
          <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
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
                hint:
                  when(after.lowest.day) +
                  (!f.blocked && f.lowest.balance !== after.lowest.balance
                    ? " · Was " + money(f.lowest.balance)
                    : ""),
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
          <p className="bad text-[13px] tabular-nums">
            First below reserve on {when(after.breach.day)} · maximum shortfall{" "}
            {money(after.gap)}
          </p>
        )}
        {test ? (
          <div className="flex flex-wrap justify-end gap-2 border-t border-border/60 pt-3 max-sm:*:grow max-sm:*:text-sm">
            <Button
              size="sm-touch"
              variant={copy && patch ? "outline" : "default"}
              onClick={() => onDone("", false)}
            >
              Keep current plan
            </Button>
            {copy && patch && (
              <Button size="sm-touch" onClick={() => copy(patch, test.name)}>
                Try in a copy
              </Button>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap justify-end gap-2 border-t border-border/60 pt-3 max-sm:*:grow max-sm:*:text-sm">
            <Button
              size="sm-touch"
              variant="outline"
              onClick={() => decide(false)}
            >
              Reject
            </Button>
            <Button size="sm-touch" onClick={() => decide(true)}>
              Approve change
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}
