/* Adapted from Thesys packages/libraries/intelligent-ui/src/components/{Form,Field}
 * @ ddaec48 and T3 Tools Inc. apps/web/src/components/chat/ComposerPendingApprovalActions.tsx
 * @ 0cf50e1. MIT, see LICENSE.visuals and LICENSE.shell. */
"use client";

import { useId, useState, type ReactNode } from "react";
import { CircleAlert, LockKeyhole } from "lucide-react";
import { Badge } from "@/shell/components/ui/badge";
import { Button } from "@/shell/components/ui/button";
import { Checkbox } from "@/shell/components/ui/checkbox";
import { ChoiceSelect } from "@/shell/components/ui/choices";
import { Input } from "@/shell/components/ui/input";
import { Kpis } from "@/visuals/charts/Kpis";
import { formatAmount } from "@/lib/currencies";
import {
  formPreview,
  type FieldId,
  type FormDraft,
} from "@/lib/dashboard-form";
import { dateLabel, dayNumber } from "@/lib/transactions";
import { useWork } from "./context";

export type { FieldId } from "@/lib/dashboard-form";

function FieldError({ id, error }: { id: string; error?: string }) {
  if (!error) return null;
  return (
    <span
      id={id}
      role="alert"
      className="flex items-start gap-1 text-xs text-destructive-foreground"
    >
      <CircleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" />
      {error}
    </span>
  );
}

function Field({
  id,
  label,
  detail,
  error,
  children,
}: {
  id: string;
  label: string;
  detail?: ReactNode;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-muted-foreground">
        <label htmlFor={id}>{label}</label>
        {detail && <span id={id + "-detail"}>{detail}</span>}
      </div>
      {children}
      <FieldError id={id + "-error"} error={error} />
    </div>
  );
}

type Fields = { fields: readonly FieldId[] };

export function DashboardForm({ fields }: Fields) {
  const { l, p, t } = useWork();
  // A saved answer, undo or account change invalidates any unsubmitted edits.
  const source = JSON.stringify(
    [l.space, l.accountId, l.revision, t.id, p, fields],
    (_, value) => (typeof value === "bigint" ? value.toString() : value),
  );
  return <ScenarioForm key={source} fields={fields} />;
}

function ScenarioForm({ fields }: Fields) {
  const { l, p, f, edit, notify } = useWork();
  const prefix = useId();
  const [draft, setDraft] = useState<FormDraft>({});
  const {
    values,
    currency,
    advanceCurrency,
    ceiling,
    payment,
    payments,
    paused,
    renewals,
    changedPayment,
    errors,
    changed,
    patch,
    result,
  } = formPreview(l, p, fields, draft);
  const personal = l.space === "Personal";
  const canApply = changed && !!result && !result.blocked;
  const cash = (amount: bigint) => formatAmount(amount, l.accountCurrency);
  const calendar = (day: number) =>
    personal ? dateLabel(day, true) : "Mar " + day;
  const change = (edits: FormDraft) => setDraft({ ...draft, ...edits });
  const editingPayment =
    fields.includes("payDate") || fields.includes("advance");
  const firstPaymentField = fields.find(
    (key) => key === "payDate" || key === "payment" || key === "advance",
  );

  function control(
    id: Exclude<FieldId, "payment" | "skipRenewals"> | "advanceDate",
    label: string,
    unit?: string,
  ) {
    const locked = id === "purchaseDate" && p.locked;
    const target = prefix + id;
    return (
      <Field
        key={id}
        id={target}
        label={label}
        error={errors[id]}
        detail={
          locked ? (
            <span className="gold inline-flex items-center gap-1">
              <LockKeyhole className="size-3" aria-hidden />
              Locked
            </span>
          ) : (
            unit
          )
        }
      >
        <Input
          id={target}
          size="sm"
          nativeInput
          disabled={locked}
          type={unit ? "text" : "date"}
          min={unit ? undefined : personal ? "1900-01-01" : "2027-03-01"}
          max={unit ? undefined : personal ? "2199-12-31" : "2027-03-31"}
          inputMode={unit ? "decimal" : undefined}
          value={values[id]}
          aria-invalid={!!errors[id]}
          aria-describedby={
            [
              unit || locked ? target + "-detail" : "",
              errors[id] ? target + "-error" : "",
            ]
              .filter(Boolean)
              .join(" ") || undefined
          }
          onChange={(event) => change({ [id]: event.target.value })}
        />
      </Field>
    );
  }

  function renderField(id: FieldId) {
    if (id === "price") return control(id, "Purchase price", currency);
    if (id === "purchaseDate") return control(id, "Purchase date");
    if (id === "invoiceDate") return control(id, "Invoice date");
    if (id === "skipRenewals")
      return (
        <fieldset key={id} className="col-span-full min-w-0">
          <legend className="mb-1 text-xs text-muted-foreground">
            Skip renewals in this scenario
          </legend>
          {renewals.length ? (
            <div className="max-h-44 divide-y divide-border/60 overflow-y-auto rounded-lg border border-border/60">
              {renewals.map((row) => (
                <label
                  key={row.id}
                  className="flex cursor-pointer items-center gap-2 px-2.5 py-2 text-[13px] hover:bg-accent/40"
                >
                  <Checkbox
                    checked={values.skipRenewals.includes(row.id)}
                    aria-label={"Skip " + row.label + " on " + row.date}
                    onCheckedChange={(checked) =>
                      change({
                        skipRenewals: checked
                          ? [...values.skipRenewals, row.id]
                          : values.skipRenewals.filter(
                              (item) => item !== row.id,
                            ),
                      })
                    }
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{row.label}</span>
                    <span className="block text-xs text-muted-foreground">
                      {dateLabel(dayNumber(row.date), true)}
                    </span>
                  </span>
                  <span className="max-w-1/2 wrap-anywhere text-right font-medium">
                    {formatAmount(-row.amount, row.currency)}
                  </span>
                </label>
              ))}
            </div>
          ) : (
            <span className="text-sm">
              No planned renewals in this account.
            </span>
          )}
          <FieldError id={prefix + id + "-error"} error={errors.skipRenewals} />
        </fieldset>
      );
    if (personal && !payment)
      return id === firstPaymentField ? (
        <div key={id} className="col-span-full text-sm text-muted-foreground">
          Add a planned invoice or income to adjust payment timing. Settled
          entries and transfers stay fixed.
        </div>
      ) : null;
    if (id === "payment" && payment)
      return (
        <div
          key={id}
          className="col-span-full flex min-w-0 flex-col gap-1 [&_button]:min-w-0"
        >
          <span className="text-xs text-muted-foreground">Planned payment</span>
          <ChoiceSelect
            label="Planned payment"
            value={payment.id}
            items={payments.map((row) => ({
              value: row.id,
              label:
                row.label +
                " · " +
                formatAmount(row.amount, row.currency) +
                " · " +
                row.date,
            }))}
            onChange={(next) => {
              if (next !== payment.id)
                change({
                  payment: next,
                  payDate: undefined,
                  advance: undefined,
                  advanceDate: undefined,
                });
            }}
          />
          <FieldError id={prefix + id + "-error"} error={errors.payment} />
        </div>
      );
    if (paused) return null;
    if (id === "payDate") return control(id, "Payment date");
    if (id === "advance")
      return (
        <div
          key={id}
          className={
            personal
              ? "col-span-full grid grid-cols-subgrid gap-2"
              : "col-span-full space-y-1.5"
          }
        >
          {control(id, "Advance amount", advanceCurrency)}
          {personal && control("advanceDate", "Advance date")}
          <span className="col-span-full block text-xs text-muted-foreground">
            {personal
              ? "Up to " +
                formatAmount(ceiling, advanceCurrency) +
                " before the remaining payment."
              : "Up to " +
                formatAmount(ceiling, advanceCurrency) +
                " on March 11 if the invoice arrives later."}
          </span>
        </div>
      );
    return null;
  }

  return (
    <form
      aria-label="Scenario controls"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!canApply) return;
        edit(patch);
        notify({
          success: "Changes applied to the scenario. Ledger unchanged.",
        });
      }}
      className="@container/plan-form min-w-0 space-y-3 tabular-nums"
    >
      {payment && editingPayment && !fields.includes("payment") && (
        <div className="text-xs text-muted-foreground wrap-anywhere">
          {payment.label} · {formatAmount(payment.amount, payment.currency)} ·{" "}
          {payment.date}
        </div>
      )}
      <div className="grid min-w-0 grid-cols-1 gap-3 @min-[22rem]/plan-form:grid-cols-2 [&>:only-child]:col-span-full">
        {fields.map(renderField)}
      </div>
      {paused && (fields.includes("payment") || editingPayment) && (
        <div className="text-xs text-muted-foreground">
          {payment?.label} is paused during unpaid leave.
        </div>
      )}
      {changedPayment && (p.personal?.advance || p.personal?.payOn) && (
        <div className="text-xs text-muted-foreground">
          Switching payments replaces the earlier timing and advance.
        </div>
      )}
      {result &&
        (result.blocked ? (
          <div role="status" className="text-sm text-warning-foreground">
            Rate needed for {result.blocked.label}.
          </div>
        ) : (
          <div className="space-y-2.5 border-t border-border/60 pt-3">
            <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
              <Badge variant={changed ? "info" : "secondary"}>
                {changed ? "Preview" : "Current scenario"}
              </Badge>
              <span className={result.gap ? "bad" : "text-muted-foreground"}>
                {result.gap
                  ? cash(result.gap) + " below reserve"
                  : cash(l.reserve) + " reserve holds"}
              </span>
            </div>
            <Kpis
              items={[
                {
                  label: "Lowest balance",
                  value: cash(result.lowest.balance),
                  tone: result.gap ? "bad" : "good",
                  hint: calendar(result.lowest.day),
                },
                {
                  label: "Closing balance",
                  value: cash(result.final),
                  hint:
                    changed && !f.blocked && f.final !== result.final
                      ? "From " + cash(f.final)
                      : undefined,
                },
              ]}
            />
          </div>
        ))}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button
          size="sm"
          type="button"
          variant="outline"
          className="text-[13px]"
          disabled={!Object.keys(draft).length}
          onClick={() => setDraft({})}
        >
          Reset
        </Button>
        <Button
          size="sm"
          type="submit"
          className="text-[13px] disabled:border-border/60 disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100 disabled:shadow-none"
          disabled={!canApply}
        >
          Apply to scenario
        </Button>
      </div>
    </form>
  );
}
