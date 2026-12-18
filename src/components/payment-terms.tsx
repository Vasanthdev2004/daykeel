/* Reuses apps/web/src/components/settings/settingsLayout.tsx @ 0cf50e1
 * and Thesys dashboard metrics/Kpis @ ddaec48. MIT, see LICENSE.shell and LICENSE.visuals. */
"use client";

import { useId } from "react";
import { RotateCcw, CalendarMinus2 } from "lucide-react";
import {
  applyClientLimit,
  previewRenewals,
  type solveAdvance,
} from "@/lib/advance";
import {
  amountText,
  formatAmount,
  minorDigits,
  parseAmount,
} from "@/lib/currencies";
import { clientLimit } from "@/lib/scenarios";
import { blocks } from "@/lib/layout-language";
import { dateLabel, dayNumber, type Transaction } from "@/lib/transactions";
import { Button } from "@/shell/components/ui/button";
import { Label } from "@/shell/components/ui/label";
import { SettingResetButton } from "@/shell/components/settings/settingsLayout";
import { Kpis } from "@/visuals/charts/Kpis";
import { FundingBar } from "@/visuals/charts/FundingBar";
import { Input, useWork } from "./context";

type Split = NonNullable<ReturnType<typeof solveAdvance>>;

export function LimitField({ row }: { row: Transaction }) {
  const { p, l, update, confirmTerms } = useWork();
  const id = useId();
  const cap = clientLimit(p, row);
  function set(value: bigint | null) {
    update({ plan: applyClientLimit(l, p, row, value) });
    confirmTerms();
  }
  return (
    <div className="flex items-center gap-2">
      <Label
        htmlFor={id}
        className="text-xs font-normal text-muted-foreground sm:text-xs"
      >
        Client cap
      </Label>
      {cap !== null && (
        <SettingResetButton
          label="Remove cap"
          inputId={id}
          onReset={() => set(null)}
        />
      )}
      <Input
        key={row.id}
        id={id}
        label="Client cap"
        prefix={row.currency}
        className="w-32"
        inputMode={minorDigits(row.currency) ? "decimal" : "numeric"}
        placeholder="No cap"
        text={cap === null ? "" : amountText(cap, row.currency)}
        onText={(text) => {
          const value = text ? parseAmount(text, row.currency) : null;
          if (text && (value === null || value < 0n || value > row.amount))
            return false;
          set(value);
          return true;
        }}
      />
    </div>
  );
}

export function LimitGap({ offer }: { offer: Split }) {
  const { l } = useWork();
  const { atLimit, limit, date, amount, transaction } = offer;
  if (limit === null || !atLimit || atLimit.blocked || !atLimit.breach)
    return null;
  return (
    <div className="space-y-2.5" data-slot="client-gap">
      <Kpis
        items={[
          {
            label: "Needed by " + dateLabel(dayNumber(date)),
            value: formatAmount(amount, transaction.currency),
          },
          {
            label: "Client cap",
            value: formatAmount(limit, transaction.currency),
          },
          {
            label: "Still short",
            value: formatAmount(atLimit.gap, l.accountCurrency),
            tone: "bad",
          },
        ]}
      />
      <div className="[&_[role=progressbar]>span]:bg-foreground/75">
        <FundingBar
          label="Advance covered by the client cap"
          funded={limit}
          required={amount}
        />
      </div>
      <div className="text-xs text-muted-foreground">
        At the cap, the balance falls to{" "}
        {formatAmount(atLimit.lowest.balance, l.accountCurrency)} on{" "}
        {dateLabel(atLimit.lowest.day)}. The payment request is paused.
      </div>
    </div>
  );
}

export function RenewalTests({
  row,
  offer,
}: {
  row: Transaction;
  offer: Split | null;
}) {
  const { l, p, edit, t } = useWork();
  const skipped = p.personal?.skipped ?? [];
  const omitted = l.transactions.filter(
    (r) =>
      skipped.includes(r.id) &&
      r.kind === "subscription" &&
      r.status === "planned",
  );
  const choices = offer?.atLimit
    ? previewRenewals(l, p, offer, new Date().toISOString().slice(0, 10))
    : [];
  if (!choices.length && !omitted.length) return null;

  function restore(id: string) {
    const next = {
      ...p,
      personal: { ...p.personal, skipped: skipped.filter((v) => v !== id) },
    };
    const cap = clientLimit(next, row);
    edit(cap === null ? next : applyClientLimit(l, next, row, cap));
  }
  return (
    <div className="space-y-2" data-slot="renewal-test">
      {omitted.map((item) => (
        <div
          key={item.id}
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 px-3 py-2"
        >
          <div className="min-w-0 flex-1 basis-44 text-xs wrap-anywhere">
            <span className="font-medium">
              {item.label} excluded in this plan
            </span>
            <div className="mt-0.5 text-muted-foreground">
              These terms depend on skipping the charge. Nothing was cancelled.
            </div>
          </div>
          <Button size="sm" variant="outline" onClick={() => restore(item.id)}>
            <RotateCcw /> Restore renewal
          </Button>
        </div>
      ))}
      {choices.map(({ row: item, plan, amount }) => (
        <div
          key={item.id}
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 bg-muted/30 px-3 py-2.5"
        >
          <div className="min-w-0 flex-1 basis-48 text-xs wrap-anywhere">
            <div className="font-medium">
              {item.label} · {formatAmount(-item.amount, item.currency)} ·{" "}
              {dateLabel(dayNumber(item.date))}
            </div>
            <div className="mt-1 text-muted-foreground">
              If you can skip this charge,{" "}
              {amount
                ? "the minimum drops to " + formatAmount(amount, row.currency)
                : "you won’t need an advance"}
              .
            </div>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              edit(
                plan,
                t.code.includes(blocks.counter) ? "collection" : undefined,
              )
            }
          >
            <CalendarMinus2 /> Test without renewal
          </Button>
        </div>
      ))}
    </div>
  );
}
