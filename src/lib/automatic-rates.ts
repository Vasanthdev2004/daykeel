import type { Ledger } from "./ledger";
import { rateKey, type RateQuote, type RateRequest } from "./rates-client";
import type { Transaction } from "./transactions";

export const utcToday = () => new Date().toISOString().slice(0, 10);

// A future payment uses the latest reference available today. Once the
// payment date passes, querying a newer date would change the assumption.
const asOf = (row: Transaction, today: string) =>
  row.date < today ? row.date : today;

export function staleRate(row: Transaction, today: string) {
  return (
    row.status === "planned" &&
    !!row.quote &&
    row.quote.fetched < asOf(row, today)
  );
}

export function canFetchRate(row: Transaction, currency: string) {
  return (
    row.currency !== currency &&
    row.settlement === undefined &&
    (!row.rate || (row.status === "planned" && !!row.quote))
  );
}

type RateLedger = Pick<
  Ledger,
  "space" | "transactions" | "accountCurrency" | "autoRates"
>;

export function ratePlan(
  ledger: RateLedger,
  today: string,
  mode: "automatic" | "refresh" | ReadonlySet<string> = "automatic",
) {
  const { transactions, accountCurrency } = ledger;
  const requests = new Map<string, RateRequest>();
  // Bind responses to eligible rows, not every transaction with this pair.
  // Manual and settled rows can share the exact same pair and date.
  const selected = new Map<Transaction, string>();
  if (
    ledger.space === "Personal" &&
    (mode !== "automatic" || ledger.autoRates)
  ) {
    for (const row of transactions) {
      if (!canFetchRate(row, accountCurrency)) continue;
      if (mode === "automatic" && row.rate && !staleRate(row, today)) continue;
      const request = {
        base: row.currency,
        quote: accountCurrency,
        date: asOf(row, today),
      };
      const key = rateKey(request);
      if (typeof mode !== "string" && !mode.has(key)) continue;
      selected.set(row, key);
      requests.set(key, request);
    }
  }

  function merge(quotes: RateQuote[]) {
    const results = new Map(quotes.map((q) => [rateKey(q), q]));
    const missing = new Set<string>();
    let changed = false;
    const rows = transactions.map((row) => {
      const key = selected.get(row);
      if (!key) return row;
      const q = results.get(key);
      if (!q || (row.quote && q.observed < row.quote.observed)) {
        missing.add(key);
        return row;
      }
      if (
        q.rate === row.rate &&
        row.quote?.fetched === today &&
        row.quote.observed === q.observed
      )
        return row;
      changed = true;
      return {
        ...row,
        rate: q.rate,
        quote: { source: q.source, observed: q.observed, fetched: today },
      };
    });
    return { rows: changed ? rows : transactions, missing };
  }

  return { requests: [...requests.values()], merge };
}
