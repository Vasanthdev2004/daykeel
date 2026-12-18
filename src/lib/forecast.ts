import type { Entry, Ledger } from "./ledger";
import { settledValue } from "./transactions";
import { settle } from "./money";
import { entries, type Scenario } from "./scenarios";

export type Posting = Entry & { delta: bigint; balance: bigint };
export type Forecast =
  | {
      blocked: null;
      series: Posting[];
      breach: Posting | null;
      lowest: Posting;
      gap: bigint;
      final: bigint;
    }
  | { blocked: Entry };

export function forecast(ledger: Ledger, plan: Scenario): Forecast {
  const series: Posting[] = [];
  let breach: Posting | null = null;
  let balance = 0n;
  for (const row of entries(ledger, plan)) {
    const delta = row.transaction
      ? settledValue(row.transaction, ledger.accountCurrency)
      : ledger.space === "Personal"
        ? row.amount
        : settle(row.amount, row.currency, ledger.rates);
    if (delta === null) return { blocked: row };
    balance += delta;
    const point = { ...row, delta, balance };
    series.push(point);
    if (!breach && balance < ledger.reserve) breach = point;
  }
  const lowest = series.reduce((a, b) => (a.balance <= b.balance ? a : b));
  return {
    blocked: null,
    series,
    breach,
    lowest,
    gap: breach ? ledger.reserve - lowest.balance : 0n,
    final: balance,
  };
}
export function balanceOn(series: Posting[], day: number) {
  return (
    series.filter((p) => p.day <= day).at(-1)?.balance ?? series[0].balance
  );
}
