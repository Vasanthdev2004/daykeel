"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import {
  CalendarClock,
  LockKeyhole,
  Plus,
  ScanLine,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UnlockKeyhole,
} from "lucide-react";
import { Button } from "@/shell/components/ui/button";
import { ActionButton } from "@/shell/components/ui/action-button";
import { Card } from "@/shell/components/ui/card";
import { Input } from "@/shell/components/ui/input";
import { cn } from "@/shell/lib/utils";
import { localDay } from "../lib/agent-actions";
import { amountText, formatAmount, parseAmount } from "../lib/currencies";
import { forecast } from "../lib/forecast";
import {
  basketLimit,
  basketSchema,
  type BasketItem,
  type Scenario,
} from "../lib/scenarios";
import { scheduleBasket } from "../lib/shopping-plan";
import { dateLabel, dayNumber } from "../lib/transactions";
import { AnimatedAmount } from "./animated-amount";
import { useWork } from "./context";
import { SnapPlan } from "./snap-plan";

type Row = Omit<BasketItem, "amount"> & { price: string };
const example: Row[] = [
  { name: "Portrait lens", price: "1200", date: "2027-03-02" },
  { name: "Tripod", price: "550", date: "2027-03-02" },
];
const draft = (items: BasketItem[], code: string): Row[] =>
  items.map(({ amount, ...item }) => ({
    ...item,
    price: amountText(amount, code),
  }));

export function ShoppingPlan({
  startWithScan,
  back,
  top,
  heading,
}: {
  startWithScan: boolean;
  back: () => void;
  top: () => void;
  heading: (scanning: boolean, cancelScan?: () => void) => ReactNode;
}) {
  const { l, p, t, f, edit, notify } = useWork();
  const personal = l.space === "Personal";
  const code = l.accountCurrency;
  const money = (n: bigint) => formatAmount(n, code);
  const when = (day: number) =>
    personal ? dateLabel(day, true) : "Mar " + day;
  const date = (iso: string) => dateLabel(dayNumber(iso), personal);
  const existing = p.basket ?? [];
  const [rows, setRows] = useState<Row[]>(() =>
    !startWithScan && !p.basket && l.space === "Studio" && t.id === "purchase"
      ? example
      : draft(existing, code),
  );
  const [scan, setScan] = useState<"start" | "append" | null>(
    startWithScan ? "start" : null,
  );
  const [review, setReview] = useState<Scenario>();
  const lastName = useRef<HTMLInputElement>(null);
  const ready = review === p;
  const full = rows.length >= basketLimit;
  const preview = useMemo(() => {
    const parsed = basketSchema.safeParse(
      rows.map(({ price, ...item }) => ({
        ...item,
        amount: parseAmount(price.trim(), code),
      })),
    );
    if (
      !parsed.success ||
      (!personal &&
        parsed.data.some((item) => !item.date.startsWith("2027-03-")))
    )
      return null;
    const items = parsed.data;
    const result = forecast(l, { ...p, basket: items });
    const alternative =
      !result.blocked && result.breach && items.length
        ? scheduleBasket(l, p, items)
        : null;
    const total = items.reduce((sum, item) => sum + item.amount, 0n);
    return { items, result, alternative, total };
  }, [rows, code, l, p, personal]);
  const changed =
    preview &&
    (preview.items.length !== existing.length ||
      preview.items.some((item, i) => {
        const old = existing[i];
        return (
          old.name !== item.name ||
          old.amount !== item.amount ||
          old.date !== item.date ||
          !!old.fixed !== !!item.fixed
        );
      }));
  const primary =
    !f.blocked &&
    f.series.find((row) => row.id === "purchase" && row.delta < 0n);
  const result = preview?.result;
  const suggestion = preview?.alternative;
  const start = personal ? localDay() : "2027-03-08";
  function change(i: number, patch: Partial<Row>) {
    setRows(rows.map((row, j) => (j === i ? { ...row, ...patch } : row)));
  }
  function cancelScan() {
    setScan(null);
    top();
  }

  if (scan && !full)
    return (
      <>
        {heading(true, scan === "append" ? cancelScan : undefined)}
        <SnapPlan
          onUse={(item) => {
            setRows([...rows, ...draft([item], code)]);
            cancelScan();
          }}
        />
      </>
    );

  return (
    <>
      {heading(false)}
      <div className="space-y-2 sm:space-y-3" data-basket="">
        {scan && full && (
          <p className="gold" role="status">
            Your basket is full. Remove an item before scanning another.
          </p>
        )}
        <p className="text-sm text-muted-foreground wrap-anywhere">
          {primary ? (
            <>
              Already planned ·{" "}
              <strong className="text-foreground">
                {primary.label} · {money(-primary.delta)} on {when(primary.day)}
              </strong>
              .{" "}
            </>
          ) : (
            <>
              Test up to {basketLimit} purchases in {code}.{" "}
            </>
          )}
          Your ledger stays unchanged.
        </p>
        {!ready && (
          <>
            <div className="divide-y divide-border/60 rounded-2xl border border-border/80 bg-card/70 px-3 @lg:px-4">
              <div className="flex items-center justify-between gap-2 py-2">
                <h3 className="font-medium">
                  {rows === example ? "Example basket" : "Shopping basket"} ·{" "}
                  <span className="text-muted-foreground tabular-nums">
                    {rows.length}/{basketLimit} · {code}
                  </span>
                </h3>
                {rows.length > 0 && (
                  <Button
                    size="sm"
                    className="text-xs"
                    variant="ghost-muted"
                    onClick={() => setRows([])}
                  >
                    Clear basket
                  </Button>
                )}
              </div>
              {rows.length > 0 && (
                <div
                  aria-hidden
                  className="hidden grid-cols-[minmax(0,1fr)_minmax(90px,0.6fr)_155px_32px_32px] gap-2 border-0 pt-2 text-xs text-muted-foreground @xl:grid"
                >
                  <span>Item name</span>
                  <span>Price · {code}</span>
                  <span>Purchase date</span>
                </div>
              )}
              {rows.map((row, i) => (
                <div
                  key={i}
                  className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto] items-center gap-2 py-2 max-sm:[@media(max-height:825px)]:py-1 @xl:grid-cols-[minmax(0,1fr)_minmax(90px,0.6fr)_155px_auto_auto]"
                  data-basket-item=""
                >
                  <Input
                    ref={i === rows.length - 1 ? lastName : undefined}
                    aria-label={"Item " + (i + 1) + " name"}
                    maxLength={80}
                    className="col-span-2 min-w-0 @xl:col-span-1"
                    placeholder="Item name"
                    value={row.name}
                    onChange={(e) => change(i, { name: e.currentTarget.value })}
                  />
                  <Input
                    aria-label={"Item " + (i + 1) + " price in " + code}
                    inputMode="decimal"
                    className="min-w-0 tabular-nums [&_input]:px-2"
                    placeholder={code}
                    value={row.price}
                    onChange={(e) =>
                      change(i, { price: e.currentTarget.value })
                    }
                  />
                  <Input
                    nativeInput
                    type="date"
                    aria-label={"Item " + (i + 1) + " date"}
                    className="min-w-0 tabular-nums [&_input]:px-1.5"
                    min={personal ? "1900-01-01" : "2027-03-01"}
                    max={personal ? "2199-12-31" : "2027-03-31"}
                    value={row.date}
                    onChange={(e) => change(i, { date: e.currentTarget.value })}
                  />
                  <div className="contents">
                    <ActionButton
                      size="icon"
                      variant={row.fixed ? "secondary" : "ghost-muted"}
                      className={row.fixed ? "gold" : undefined}
                      aria-label={"Keep date for item " + (i + 1)}
                      hint={row.fixed ? "Allow a later date" : "Keep this date"}
                      aria-pressed={!!row.fixed}
                      onClick={() => change(i, { fixed: !row.fixed })}
                    >
                      {row.fixed ? <LockKeyhole /> : <UnlockKeyhole />}
                    </ActionButton>
                    <ActionButton
                      size="icon"
                      variant="ghost-muted"
                      className="col-start-3 row-start-1 @xl:col-start-auto @xl:row-start-auto"
                      aria-label={"Remove item " + (i + 1)}
                      hint={row.name ? "Remove " + row.name : "Remove item"}
                      onClick={() => setRows(rows.filter((_, j) => j !== i))}
                    >
                      <Trash2 />
                    </ActionButton>
                  </div>
                </div>
              ))}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 py-1 sm:py-2">
                <Button
                  size="sm-touch"
                  className="text-sm"
                  variant="outline"
                  disabled={full}
                  onClick={() => {
                    setRows([...rows, { name: "", price: "", date: start }]);
                    requestAnimationFrame(() => lastName.current?.focus());
                  }}
                >
                  <Plus />
                  Add item
                </Button>
                <Button
                  size="sm-touch"
                  className="text-sm"
                  variant="ghost"
                  disabled={full}
                  onClick={() => {
                    setScan("append");
                    top();
                  }}
                >
                  <ScanLine />
                  Scan price
                </Button>
                {l.space === "Studio" && !rows.length && (
                  <Button
                    variant="ghost-muted"
                    size="sm-touch"
                    onClick={() => setRows(example)}
                  >
                    Try lens + tripod
                  </Button>
                )}
                {!!rows.length && (
                  <p className="ms-auto flex items-center gap-1 text-xs text-muted-foreground">
                    <LockKeyhole className="size-3.5" aria-hidden />
                    <span className="max-sm:hidden">Lock to keep a date</span>
                    <span className="sm:hidden">
                      {rows.filter((row) => row.fixed).length} fixed
                    </span>
                  </p>
                )}
              </div>
            </div>
          </>
        )}
        {!preview ? (
          <p role="status" className="text-sm text-muted-foreground">
            Enter each name, a positive price in {code} and a valid{" "}
            {personal ? "" : "March 2027 "}date.
          </p>
        ) : result?.blocked ? (
          <p role="status">
            Add a rate for {result.blocked.label} to check these purchases.
          </p>
        ) : (
          result &&
          (rows.length > 0 || existing.length > 0) && (
            <>
              <section
                className="space-y-2 rounded-2xl border border-border/80 bg-card/70 p-3 @lg:space-y-2.5 @lg:p-4"
                data-basket-result={result.breach ? "short" : "holds"}
              >
                <div className="flex items-center gap-2">
                  {result.breach ? (
                    <ShieldAlert className="bad size-5 shrink-0" />
                  ) : (
                    <ShieldCheck className="good size-5 shrink-0" />
                  )}
                  <h3
                    role="status"
                    className="text-base font-medium wrap-anywhere"
                  >
                    {result.breach
                      ? money(result.gap) + " below reserve"
                      : "Your " + money(l.reserve) + " reserve holds"}
                  </h3>
                </div>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 tabular-nums @lg:grid-cols-3">
                  <div>
                    <dt className="text-xs text-muted-foreground">
                      Basket total
                    </dt>
                    <dd className="text-xl font-semibold tracking-tight wrap-anywhere">
                      <AnimatedAmount text={money(preview.total)} />
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">
                      Low on {when(result.lowest.day)}
                    </dt>
                    <dd
                      className={cn(
                        "text-xl font-semibold tracking-tight wrap-anywhere",
                        result.breach ? "bad" : "good",
                      )}
                    >
                      <AnimatedAmount text={money(result.lowest.balance)} />
                    </dd>
                  </div>
                  <div className="col-span-2 flex flex-wrap items-baseline gap-x-1 text-xs text-muted-foreground @lg:col-span-1 @lg:block">
                    <dt>Closing balance</dt>
                    <dd className="wrap-anywhere">
                      <span className="text-foreground @lg:text-xl @lg:font-semibold @lg:tracking-tight">
                        {money(result.final)}
                      </span>
                      {!f.blocked &&
                        f.final !== result.final &&
                        " · was " + money(f.final)}
                    </dd>
                  </div>
                </dl>
                {!ready && suggestion && (
                  <div
                    className="flex flex-wrap items-center gap-2 border-t border-border/70 pt-2.5"
                    data-basket-suggestion=""
                  >
                    <div className="min-w-[min(100%,13rem)] flex-1 space-y-1">
                      <p className="flex items-center gap-2 font-medium max-sm:sr-only">
                        <CalendarClock className="size-4" />A schedule that fits
                      </p>
                      {suggestion.schedule.map(
                        (item, i) =>
                          item.date !== rows[i].date && (
                            <p key={i} className="wrap-anywhere">
                              Move <strong>{item.name}</strong> from{" "}
                              {date(rows[i].date)} to{" "}
                              <strong>{date(item.date)}</strong>.
                            </p>
                          ),
                      )}
                      <p className="text-xs text-muted-foreground">
                        New low {money(suggestion.result.lowest.balance)} on{" "}
                        {when(suggestion.result.lowest.day)}.
                      </p>
                    </div>
                    <Button
                      size="sm-touch"
                      className="text-sm max-sm:w-full sm:h-9"
                      onClick={() => setRows(draft(suggestion.schedule, code))}
                    >
                      Try these dates
                    </Button>
                  </div>
                )}
                {!ready && !suggestion && result.breach && !!rows.length && (
                  <p className="text-sm text-muted-foreground">
                    No later schedule fits these prices and fixed dates
                    {personal ? " with the income in this plan" : " in March"}.
                    Try a smaller basket or change a fixed date.
                  </p>
                )}
              </section>
              {changed && !ready && (
                <div className="flex justify-end">
                  <Button
                    className="max-sm:h-11 max-sm:w-full"
                    variant={suggestion ? "outline" : "default"}
                    onClick={() => {
                      setReview(p);
                      top();
                    }}
                  >
                    {rows.length ? "Review basket" : "Review removal"}
                  </Button>
                </div>
              )}
              {ready && changed && (
                <Card
                  title={
                    rows.length
                      ? "Review basket"
                      : "Remove all basket purchases"
                  }
                  badge="Simulation"
                  data-basket-review=""
                >
                  <div className="space-y-3">
                    <p className="text-sm">
                      This{" "}
                      {existing.length
                        ? "replaces all " +
                          existing.length +
                          " saved basket purchases"
                        : "adds these purchases"}{" "}
                      in this decision only.
                    </p>
                    <ul className="divide-y divide-border/60">
                      {preview.items.map((item, i) => (
                        <li
                          key={i}
                          className="flex flex-wrap items-center justify-between gap-2 py-2 tabular-nums"
                        >
                          <span className="wrap-anywhere">
                            {item.name} · {date(item.date)}
                            {item.fixed ? " · fixed" : ""}
                          </span>
                          <strong>{money(item.amount)}</strong>
                        </li>
                      ))}
                    </ul>
                    {result.breach && (
                      <p className="bad">
                        The plan first falls below reserve on{" "}
                        {when(result.breach.day)}.
                      </p>
                    )}
                    <div className="flex flex-wrap justify-end gap-2">
                      <Button
                        variant="outline"
                        onClick={() => setReview(undefined)}
                      >
                        Reject
                      </Button>
                      <Button
                        onClick={() => {
                          if (!edit({ basket: preview.items })) return;
                          back();
                          notify({
                            success: rows.length
                              ? "Basket saved to this decision."
                              : "Basket removed from this decision.",
                          });
                        }}
                      >
                        Approve change
                      </Button>
                    </div>
                  </div>
                </Card>
              )}
            </>
          )
        )}
      </div>
    </>
  );
}
