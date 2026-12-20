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

// An extra debit reduces the balance from its posting onward. Settled money
// is available first, but a planned receipt on the same day may arrive later.
export function lowFromDebit(series: Posting[], day: number) {
  let low = series[0];
  for (const row of series) {
    if (row.day < day || (row.day === day && row.status === "settled"))
      low = row;
    else if (row.balance < low.balance) low = row;
  }
  return low;
}

/** A new debit lowers all subsequent balances by its full cost. In a plan
 * that already holds the reserve, wait until the last insufficient balance
 * recovers. A planned credit arrives after same-day hypothetical debits. */
export function firstSpendDay(
  series: Posting[],
  reserve: bigint,
  cost: bigint,
) {
  const need = reserve + cost;
  const index = series.findLastIndex((row) => row.balance < need);
  if (index < 0) return 0;
  const credit = series[index + 1];
  return credit ? credit.day + (credit.status === "settled" ? 0 : 1) : Infinity;
}
