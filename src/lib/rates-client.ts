import { z } from "zod";
import { post } from "./transport";
import { isCurrency } from "./currencies";
import { decimal } from "./money";
import { dateSchema, dayNumber } from "./transactions";

const currency = z.string().refine(isCurrency);
const pair = { base: currency, quote: currency, date: dateSchema };
const request = z.strictObject(pair).refine((r) => r.base !== r.quote);
const batchSize = 50;
export const ratesBody = z.strictObject({
  requests: z.array(request).min(1).max(batchSize),
});
export const maxRateAgeDays = 7;
const quote = z.strictObject({
  ...pair,
  rate: z.string().refine((s) => !!decimal(s)?.n),
  observed: dateSchema,
  source: z.literal("Frankfurter"),
});
export type RateRequest = z.infer<typeof request>;
export type RateQuote = z.infer<typeof quote>;

export function rateKey({ base, quote, date }: RateRequest) {
  return [base, quote, date].join("/");
}

// Project the three public fields before serialization, even if a caller passes
// a ledger row with additional properties. Group nearby dates for range reads.
export async function fetchRates(
  requests: RateRequest[],
  signal: AbortSignal,
): Promise<RateQuote[]> {
  signal.throwIfAborted();
  const unique = new Map<string, RateRequest>();
  for (const { base, quote, date } of requests) {
    const row = request.parse({ base, quote, date });
    unique.set(rateKey(row), row);
  }
  const pending = [...unique.values()].sort((a, b) =>
    rateKey(a).localeCompare(rateKey(b)),
  );
  const results: RateQuote[] = [];
  let failed = false;
  for (let i = 0; i < pending.length; i += batchSize) {
    const batch = pending.slice(i, i + batchSize);
    try {
      const response = await post("/api/rates", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-What-If": "1" },
        body: JSON.stringify({ requests: batch }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
      });
      if (!response.ok) throw new Error();
      const { quotes } = z
        .strictObject({ quotes: z.array(quote).max(batch.length) })
        .parse(await response.json());
      const wanted = new Set(batch.map(rateKey));
      const today = new Date().toISOString().slice(0, 10);
      for (const row of quotes) {
        const key = rateKey(row);
        const asOf = row.date > today ? today : row.date;
        const age = dayNumber(asOf) - dayNumber(row.observed);
        if (!wanted.delete(key) || age < 0 || age > maxRateAgeDays)
          throw new Error();
      }
      results.push(...quotes);
    } catch {
      signal.throwIfAborted();
      failed = true;
    }
  }
  signal.throwIfAborted();
  if (failed && !results.length)
    throw new Error(
      "Couldn’t load exchange rates. Try again or enter a manual rate.",
    );
  return results;
}
