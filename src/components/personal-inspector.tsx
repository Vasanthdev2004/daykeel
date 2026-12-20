/* Adapted from apps/web/src/components/settings/settingsLayout.tsx
 * and usage/UsagePage.tsx @ 0cf50e1. MIT, see LICENSE.shell. */
"use client";
import { useId } from "react";
import {
  ArrowLeft,
  FileUp,
  Plus,
  List,
  CalendarClock,
  ChevronRight,
  RefreshCw,
  Wallet,
} from "lucide-react";
import { SettingsSection } from "@/shell/components/settings/settingsLayout";
import { Button } from "@/shell/components/ui/button";
import { Badge } from "@/shell/components/ui/badge";
import { Label } from "@/shell/components/ui/label";
import { Switch } from "@/shell/components/ui/switch";
import { Alert, AlertDescription } from "@/shell/components/ui/alert";
import { CurrencyPicker } from "./currency-picker";
import { staleRate } from "@/lib/automatic-rates";
import { formatAmount, parseAmount, amountText } from "@/lib/currencies";
import {
  dateLabel,
  dayNumber,
  settledValue,
  type Transaction,
} from "@/lib/transactions";
import { balanceOn } from "@/lib/forecast";
import { Input, useWork } from "./context";
import { PersonalReport } from "./personal-report";
import { BalanceComparison } from "@/visuals/charts/BalanceComparison";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@/shell/components/ui/tooltip";

function RateSource({ row }: { row: Transaction }) {
  if (row.settlement !== undefined) return <>Fixed settlement</>;
  if (!row.rate) return null;
  return (
    <>
      {row.quote ? (
        <>
          {row.quote.source} · Observed {row.quote.observed}
          <span className="block">
            Fetched {row.quote.fetched}
            {row.status === "planned" && " · Assumption"}
          </span>
        </>
      ) : row.status === "planned" ? (
        "Manual · Assumption"
      ) : (
        "Manual"
      )}
    </>
  );
}

function ExchangeRates() {
  const { l, setLedger, fx, manage } = useWork();
  const id = useId();
  const currency = l.accountCurrency;
  const foreign = l.transactions.filter((row) => row.currency !== currency);
  const missing = (row: Transaction) => settledValue(row, currency) === null;
  const needed = foreign.filter(missing);
  return (
    <SettingsSection
      compact
      title="Exchange rates"
      headerAction={
        fx.canRefresh && (
          <Button
            size="xs"
            variant="outline"
            disabled={fx.busy}
            onClick={fx.refresh}
          >
            <RefreshCw
              className={fx.busy ? "motion-safe:animate-spin" : undefined}
            />
            {fx.busy
              ? "Fetching…"
              : fx.error
                ? "Retry rates"
                : needed.length
                  ? "Fetch rates"
                  : "Refresh rates"}
          </Button>
        )
      }
    >
      <div className="space-y-1.5 px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <Label
            htmlFor={id}
            className="cursor-pointer text-[13px] font-normal sm:text-[13px]"
          >
            Automatic rates
          </Label>
          <Switch
            id={id}
            aria-describedby={id + "-help"}
            checked={!!l.autoRates}
            onCheckedChange={(autoRates) => setLedger({ autoRates })}
          />
        </div>
        <p id={id + "-help"} className="text-xs text-muted-foreground">
          Planned estimates refresh daily. Manual rates and settlements stay
          fixed. Only pairs and dates go to Frankfurter.
        </p>
      </div>
      {fx.error && (
        <Alert variant="warning" size="compact">
          <AlertDescription>{fx.error}</AlertDescription>
        </Alert>
      )}
      {[...needed, ...foreign.filter((row) => !missing(row))].map((row) => (
        <Tooltip key={row.id}>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="multiline"
                className="w-full justify-between gap-2 rounded-none px-3 py-2.5 text-left text-[13px] font-normal sm:text-[13px]"
                onClick={() => manage(row.id)}
              />
            }
          >
            <span className="min-w-0 flex-1">
              <span className="flex items-center justify-between gap-2">
                <span className="truncate">{row.label}</span>
                <span
                  className={
                    "shrink-0 font-medium tabular-nums " +
                    (missing(row) ? "text-warning-foreground" : "")
                  }
                >
                  {row.settlement !== undefined
                    ? formatAmount(row.settlement, currency)
                    : row.rate || "Rate needed"}
                </span>
              </span>
              <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
                <span className="truncate">
                  {dateLabel(dayNumber(row.date))} · {row.currency} → {currency}
                  {row.settlement !== undefined
                    ? " · Fixed settlement"
                    : row.quote
                      ? " · " + row.quote.source
                      : row.rate
                        ? " · Manual"
                        : ""}
                </span>
                {staleRate(row, fx.today) && (
                  <Badge size="sm" variant="warning">
                    Stale
                  </Badge>
                )}
              </span>
              {row.quote && (
                <span className="sr-only">
                  <RateSource row={row} />
                </span>
              )}
            </span>
            <ChevronRight className="size-3.5 text-icon-muted" />
          </TooltipTrigger>
          <TooltipPopup>
            {row.label} · {row.date}
            <div>{missing(row) ? "Set a rate" : <RateSource row={row} />}</div>
          </TooltipPopup>
        </Tooltip>
      ))}
    </SettingsSection>
  );
}

export function PersonalInspector({
  review,
  day,
  back,
}: {
  review: boolean;
  day: number | null;
  back: () => void;
}) {
  const {
    l,
    p,
    f,
    baseline,
    manage,
    setLedger,
    edit,
    show,
    accountName,
    openAccounts,
  } = useWork();
  const accountFieldId = useId();
  const currency = l.accountCurrency;
  const money = (amount: bigint) => formatAmount(amount, currency);
  const entries = l.transactions;
  if (day !== null)
    return (
      <>
        <Button size="xs" variant="ghost-muted" onClick={back}>
          <ArrowLeft />
          Back
        </Button>
        <h2 className="text-sm font-medium">
          {dateLabel(day, true)} calculation
        </h2>
        {[f, baseline].map((result, i) =>
          result.blocked ? (
            <p key={i}>Rate needed for {result.blocked.label}</p>
          ) : (
            <SettingsSection
              compact
              key={i}
              title={i ? "Original" : "Scenario"}
            >
              {result.series
                .filter((row) => row.id === "opening" || row.day <= day)
                .map((row) => {
                  const tx = row.transaction;
                  return (
                    <div className="px-3 py-2.5" key={row.id}>
                      <div className="flex justify-between gap-2">
                        <span className="min-w-0 wrap-anywhere">
                          {row.label}
                        </span>
                        <b>{money(row.delta)}</b>
                      </div>
                      <small className="block wrap-anywhere text-muted-foreground">
                        {dateLabel(row.day, true)}
                        {tx && " · " + tx.source}
                      </small>
                      {tx && tx.currency !== currency && (
                        <small className="block wrap-anywhere">
                          {formatAmount(tx.amount, tx.currency)}
                          {tx.settlement === undefined && (
                            <>
                              {" "}
                              × {tx.rate} {currency}/{tx.currency}
                            </>
                          )}
                          <span className="block text-muted-foreground">
                            <RateSource row={tx} />
                          </span>
                        </small>
                      )}
                    </div>
                  );
                })}
              <div className="flex items-center justify-between gap-2 bg-accent/30 px-3 py-2.5 font-medium tabular-nums">
                Balance<span>{money(balanceOn(result.series, day))}</span>
              </div>
            </SettingsSection>
          ),
        )}
        {(f.blocked || baseline.blocked) && <ExchangeRates />}
      </>
    );
  if (review) {
    if (f.blocked || baseline.blocked)
      return (
        <>
          <Alert variant="warning">
            <AlertDescription>
              Resolve missing rates to compare balances.
            </AlertDescription>
          </Alert>
          <ExchangeRates />
        </>
      );
    const days = Array.from(
      new Set([...f.series, ...baseline.series].map((row) => row.day)),
    ).sort((a, b) => a - b);
    const changed = days.filter(
      (d) => balanceOn(f.series, d) !== balanceOn(baseline.series, d),
    );
    return (
      <>
        <PersonalReport />
        <SettingsSection title="Balance comparison" compact>
          <div className="p-3">
            <BalanceComparison
              before={baseline}
              after={f}
              reserve={l.reserve}
              currency={currency}
            />
          </div>
          {!!(
            p.price ||
            p.personal?.advance ||
            p.personal?.payOn ||
            p.personal?.planning ||
            p.personal?.skipped?.length
          ) && (
            <div className="p-2">
              <Button
                size="xs"
                variant="outline"
                onClick={() =>
                  edit({ price: 0n, personal: { limits: p.personal?.limits } })
                }
              >
                Reset scenario
              </Button>
            </div>
          )}
        </SettingsSection>
        <SettingsSection title="Changed balances" compact>
          {!changed.length && (
            <p className="p-3 text-xs text-muted-foreground">
              No end-of-day balances changed.
            </p>
          )}
          {changed.map((d) => (
            <Button
              size="multiline"
              key={d}
              variant="ghost"
              className="w-full flex-wrap justify-between gap-1 px-3 py-2.5 text-left text-xs font-normal tabular-nums"
              onClick={() => show(d)}
            >
              <span>{dateLabel(d, true)}</span>
              <span>
                {money(balanceOn(baseline.series, d))} →{" "}
                {money(balanceOn(f.series, d))}
              </span>
            </Button>
          ))}
        </SettingsSection>
        <SettingsSection title="Protected commitments" compact>
          <div className="flex justify-between p-3">
            <span>Reserve</span>
            <b>{money(l.reserve)}</b>
          </div>
          {f.series
            .filter((row) => row.transaction?.kind === "bill")
            .map((row) => (
              <Button
                variant="ghost"
                size="multiline"
                key={row.id}
                className="w-full justify-between p-3"
                onClick={() => show(row.day)}
              >
                <span className="truncate">{row.label}</span>
                <b>{money(row.delta)}</b>
              </Button>
            ))}
        </SettingsSection>
      </>
    );
  }
  const controls = [
    ["opening", "Opening balance"],
    ["reserve", "Protected reserve"],
  ] as const;
  return (
    <>
      <SettingsSection
        title={currency + " account"}
        compact
        headerAction={
          <Button
            size="xs"
            variant="ghost-muted"
            onClick={() => openAccounts()}
          >
            <Wallet />
            Manage accounts
          </Button>
        }
        description="Opening balance applies before the first entry."
      >
        <div className="flex items-center justify-between gap-2 px-3 py-2.5">
          <span className="min-w-0 wrap-anywhere">{accountName}</span>
          <Button
            size="xs"
            variant="outline"
            onClick={() => openAccounts("reconcile")}
          >
            Reconcile
          </Button>
        </div>
        {!entries.length &&
          !l.opening &&
          !l.reserve &&
          !l.statements?.length && (
            <div className="flex items-center justify-between gap-3 px-3 py-2.5">
              <span>Account currency</span>
              <div className="w-28">
                <CurrencyPicker
                  value={currency}
                  label={"Account currency · " + currency}
                  onChange={(accountCurrency) => setLedger({ accountCurrency })}
                />
              </div>
            </div>
          )}
        {controls.map(([key, name]) => (
          <div
            key={key}
            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
          >
            <Label
              htmlFor={accountFieldId + key}
              className="flex-1 cursor-text text-sm font-normal"
            >
              {name}
            </Label>
            <Input
              id={accountFieldId + key}
              label={name}
              prefix={currency}
              text={amountText(l[key], currency)}
              inputMode="decimal"
              onText={(value) => {
                const amount = parseAmount(value, currency);
                if (amount === null || (key === "reserve" && amount < 0n))
                  return false;
                setLedger({ [key]: amount });
                return true;
              }}
            />
          </div>
        ))}
      </SettingsSection>
      <SettingsSection title="Ledger" compact>
        <div className="p-1">
          <Button
            className="w-full justify-start text-[13px] font-normal sm:text-[13px] [&_svg]:text-icon-muted"
            variant="ghost"
            size="sm-touch"
            onClick={() => manage("list")}
          >
            <List />
            All transactions{" "}
            <Badge className="ml-auto" variant="secondary">
              {entries.length}
            </Badge>
          </Button>
        </div>
        <div className="p-1">
          <Button
            className="w-full justify-start text-[13px] font-normal sm:text-[13px] [&_svg]:text-icon-muted"
            variant="ghost"
            size="sm-touch"
            onClick={() => manage("add")}
            disabled={entries.length >= 500}
          >
            <Plus />
            Add transaction
          </Button>
        </div>
        <div className="p-1">
          <Button
            className="w-full justify-start text-[13px] font-normal sm:text-[13px] [&_svg]:text-icon-muted"
            variant="ghost"
            size="sm-touch"
            onClick={() => manage("import")}
          >
            <FileUp />
            Import CSV
          </Button>
        </div>
      </SettingsSection>
      <ExchangeRates />
      {!f.blocked && entries.length > 0 && (
        <SettingsSection title="Lowest balance" compact>
          <Button
            variant="ghost"
            size="multiline"
            className="w-full justify-start gap-2 px-3 py-2.5 text-[13px] font-normal sm:text-[13px]"
            onClick={() => show(f.lowest.day)}
          >
            <CalendarClock className="size-4 text-icon-muted" />
            {dateLabel(f.lowest.day, true)}
            <span
              className={
                "ml-auto font-medium tabular-nums " +
                (f.breach ? "bad" : "good")
              }
            >
              {money(f.lowest.balance)}
            </span>
          </Button>
        </SettingsSection>
      )}
    </>
  );
}
