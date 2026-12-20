/* T3 Tools Inc. settings/settingsLayout @ 0cf50e1 and Thesys dashboard/metrics/Stat
 * @ ddaec48 via Metric. MIT, see LICENSE.shell and LICENSE.visuals. */
"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { utcToday } from "@/lib/automatic-rates";
import { accountValue, formatAmount, isCurrency } from "@/lib/currencies";
import { decimal } from "@/lib/money";
import { fetchRates } from "@/lib/rates-client";
import { dateSchema, type Transaction } from "@/lib/transactions";
import {
  SettingResetButton,
  SettingsSection,
} from "@/shell/components/settings/settingsLayout";
import { Button } from "@/shell/components/ui/button";
import { Input } from "@/shell/components/ui/input";
import { Label } from "@/shell/components/ui/label";
import { useWork } from "./context";
import { CurrencyPicker } from "./currency-picker";
import { Kpis } from "@/visuals/charts/Kpis";
import { privateStorage, reportPrefix } from "@/lib/vault-storage";

type Quote = {
  currency: string;
  rate: string;
  reference?: Transaction["quote"];
};
const positive = (rate: string) => !!decimal(rate)?.n;

function loadQuote(key: string, account: string): Quote {
  try {
    const raw = privateStorage.getItem(key);
    const saved = raw && JSON.parse(raw);
    if (
      typeof saved?.currency === "string" &&
      isCurrency(saved.currency) &&
      saved.currency !== account
    ) {
      const rate =
        typeof saved.rate === "string" && positive(saved.rate)
          ? saved.rate
          : "";
      const ref = saved.reference;
      return {
        currency: saved.currency,
        rate,
        reference:
          rate &&
          ref?.source === "Frankfurter" &&
          dateSchema.safeParse(ref.observed).success &&
          dateSchema.safeParse(ref.fetched).success &&
          ref.observed <= ref.fetched
            ? {
                source: ref.source,
                observed: ref.observed,
                fetched: ref.fetched,
              }
            : undefined,
      };
    }
  } catch {
    // Private browsing or corrupt preferences should never block a review.
  }
  return { currency: account, rate: "" };
}

export function PersonalReport() {
  const { l } = useWork();
  return (
    <Report
      key={(l.accountId ?? "primary") + l.accountCurrency}
      account={l.accountCurrency}
    />
  );
}

function Report({ account }: { account: string }) {
  const { f, baseline, notify, fx } = useWork();
  const id = useId();
  const key = reportPrefix + account;
  const [{ currency, rate, reference }, setQuote] = useState(() =>
    loadQuote(key, account),
  );
  const request = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useLayoutEffect(() => () => request.current?.abort(), []);
  const foreign = currency !== account;
  const invalid = !!rate.trim() && !positive(rate.trim());

  // A display preference belongs to this currency pair. Never apply a previous
  // pair's rate, or write to the account, scenario, revision or undo history.
  function change(next: Quote) {
    request.current?.abort();
    request.current = null;
    setBusy(false);
    setError("");
    setQuote(next);
    const input = next.rate.trim();
    try {
      if (next.currency === account) privateStorage.removeItem(key);
      else
        privateStorage.setItem(
          key,
          JSON.stringify({
            currency: next.currency,
            rate: positive(input) ? input : "",
            reference: next.reference,
          }),
        );
    } catch {
      notify("Reporting preferences could not be saved on this device.");
    }
  }
  async function lookup() {
    const { signal } = (request.current = new AbortController());
    const date = utcToday();
    setBusy(true);
    setError("");
    try {
      const [quote] = await fetchRates(
        [{ base: account, quote: currency, date }],
        signal,
      );
      if (signal.aborted) return;
      if (!quote) {
        setError("No recent rate for this pair. Enter a manual rate.");
        return;
      }
      change({
        currency,
        rate: quote.rate,
        reference: {
          source: quote.source,
          observed: quote.observed,
          fetched: date,
        },
      });
    } catch {
      if (!signal.aborted)
        setError(
          navigator.onLine
            ? "Couldn’t load the rate. Try again or enter a manual rate."
            : "You’re offline. Reconnect to retry or enter a manual rate.",
        );
    } finally {
      if (!signal.aborted) {
        request.current = null;
        setBusy(false);
      }
    }
  }
  function converted(value: bigint) {
    const result = accountValue(value, account, currency, rate.trim());
    return result === null ? null : formatAmount(result, currency);
  }
  const blocked = f.blocked || baseline.blocked;
  const original = baseline.blocked ? null : converted(baseline.final);
  const projected = f.blocked ? null : converted(f.final);
  return (
    <SettingsSection
      compact
      hideTitle
      title="Reporting currency"
      aria-label="Personal report"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
        <div className="flex items-center gap-1.5">
          <span id={id} tabIndex={-1}>
            Report in
          </span>
          {foreign && (
            <SettingResetButton
              label="Reset reporting currency"
              inputId={id}
              onReset={() => change({ currency: account, rate: "" })}
            />
          )}
        </div>
        <div className="w-28">
          <CurrencyPicker
            value={currency}
            label="Reporting currency"
            onChange={(next) => {
              if (next !== currency) change({ currency: next, rate: "" });
            }}
          />
        </div>
      </div>
      {foreign && (
        <div className="space-y-2.5 p-3">
          {original !== null && projected !== null && (
            <Kpis
              items={[
                { label: "Original close", value: original },
                { label: "Projected close", value: projected },
              ]}
            />
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label htmlFor={id + "-rate"} className="text-xs sm:text-xs">
              {currency} per {account}
            </Label>
            <Input
              id={id + "-rate"}
              inputMode="decimal"
              autoComplete="off"
              size="sm"
              className="w-28 [&_input]:text-right [&_input]:tabular-nums"
              value={rate}
              placeholder="Enter rate"
              aria-invalid={invalid}
              aria-describedby={id + "-help"}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
              }}
              onChange={(event) =>
                change({ currency, rate: event.target.value })
              }
            />
          </div>
          {(!rate.trim() || reference) && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="xs"
                variant="outline"
                disabled={busy}
                onClick={lookup}
              >
                {busy
                  ? "Fetching…"
                  : error
                    ? "Retry rate"
                    : reference
                      ? "Refresh rate"
                      : "Fetch rate"}
              </Button>
              <span className="min-w-0 flex-1 text-xs text-muted-foreground">
                Only the pair and date go to Frankfurter.
              </span>
            </div>
          )}
          <div
            id={id + "-help"}
            className="space-y-1 text-xs text-muted-foreground"
          >
            {blocked ? (
              <p role="status">
                Resolve the missing payment rate to compare balances.
              </p>
            ) : invalid ? (
              <p role="alert" className="text-destructive-foreground">
                Use a positive rate with up to 8 decimal places.
              </p>
            ) : (
              !rate.trim() && (
                <p role="status">Enter a rate to show both closing balances.</p>
              )
            )}
            {error && (
              <p role="alert" className="text-warning-foreground">
                {error}
              </p>
            )}
            {reference && (
              <p role="status">
                {reference.fetched < fx.today && "Stale · "}
                {reference.source} · Observed {reference.observed}
                <br />
                Fetched {reference.fetched}
              </p>
            )}
            <p>
              {reference
                ? "Reference rate"
                : rate.trim()
                  ? "Manual rate"
                  : "Rate"}{" "}
              for display only. Your {account} ledger and verdict stay
              unchanged.
            </p>
          </div>
        </div>
      )}
    </SettingsSection>
  );
}
