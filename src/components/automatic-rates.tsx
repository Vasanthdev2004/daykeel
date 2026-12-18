"use client";

import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { canFetchRate, ratePlan, utcToday } from "@/lib/automatic-rates";
import type { Ledger } from "@/lib/ledger";
import { fetchRates, type RateQuote } from "@/lib/rates-client";
import type { Transaction } from "@/lib/transactions";

export function useAutomaticRates(
  l: Ledger,
  apply: (rows: Transaction[], manual: boolean) => void,
  paused = false,
) {
  const { space, accountId, accountCurrency, autoRates, transactions } = l;
  const [today, setToday] = useState(utcToday);
  useEffect(() => {
    const tick = () => setToday(utcToday());
    const midnight = Date.parse(today) + 86_400_000;
    const timer = window.setTimeout(tick, midnight - Date.now() + 100);
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", tick);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [today]);

  // Any edit to the rows, change of account or pause invalidates the request.
  // Scenario changes can continue while it runs. Commit to the latest store.
  const commit = useEffectEvent(apply);
  const scope = useMemo(
    () => ({
      space,
      accountId,
      accountCurrency,
      autoRates,
      transactions,
      paused,
      today,
    }),
    [space, accountId, accountCurrency, autoRates, transactions, paused, today],
  );
  const [manual, setManual] = useState<{
    scope: typeof scope;
    mode: "refresh" | Set<string>;
  }>();
  const [pending, setPending] = useState<typeof scope>();
  const [failure, setFailure] = useState<{
    rows: Transaction[];
    date: string;
    missing: Set<string>;
    message: string;
  }>();
  const attempted = useRef(new WeakMap<Transaction[], string>());

  useLayoutEffect(() => {
    if (scope.paused || scope.space !== "Personal") return;
    const mode = manual?.scope === scope ? manual.mode : "automatic";
    if (
      mode === "automatic" &&
      attempted.current.get(scope.transactions) === scope.today
    )
      return;
    const plan = ratePlan(scope, scope.today, mode);
    if (!plan.requests.length) return;
    const request = new AbortController();
    const { signal } = request;
    queueMicrotask(async () => {
      if (signal.aborted) return;
      setPending(scope);
      let quotes: RateQuote[] = [];
      let message = "";
      try {
        quotes = await fetchRates(plan.requests, signal);
      } catch {
        message = navigator.onLine
          ? "Couldn’t reach the rate service. Retry or enter a manual rate."
          : "You’re offline. Reconnect to retry or enter a manual rate.";
      }
      if (signal.aborted) return;
      const { rows, missing } = plan.merge(quotes);
      // Applying a partial batch or undoing it must not immediately trigger
      // the same download. New rows and a new day get a fresh attempt.
      if (scope.autoRates) {
        attempted.current.set(scope.transactions, scope.today);
        attempted.current.set(rows, scope.today);
      }
      setPending(undefined);
      setManual(undefined);
      setFailure(
        missing.size
          ? {
              rows,
              date: scope.today,
              missing,
              message:
                message ||
                "Some rates are unavailable. Retry or select a payment to enter its rate.",
            }
          : undefined,
      );
      if (rows !== scope.transactions) commit(rows, mode !== "automatic");
    });
    return () => request.abort();
  }, [scope, manual]);

  const busy = pending === scope;
  const issue =
    failure?.rows === transactions && failure.date === today
      ? failure
      : undefined;
  return {
    today,
    busy,
    error: busy ? undefined : issue?.message,
    canRefresh:
      !paused &&
      space === "Personal" &&
      transactions.some((row) => canFetchRate(row, accountCurrency)),
    refresh: () => setManual({ scope, mode: issue?.missing ?? "refresh" }),
  };
}
