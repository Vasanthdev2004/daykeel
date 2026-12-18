import { z } from "zod";
import { decimal } from "../lib/money";
import {
  maxRateAgeDays,
  rateKey,
  type RateQuote,
  type RateRequest,
} from "../lib/rates-client";
import { dateSchema, dayNumber, isoDay } from "../lib/transactions";

type Observation = Pick<RateQuote, "rate" | "observed">;
type Query = {
  base: string;
  quote: string;
  latest: boolean;
  from: number;
  to: number;
  requests: RateRequest[];
};
const cache = new Map<string, { value: Observation; expires: number }>();
// Keep provisional intraday quotes separate from completed calendar days.
function cacheKey(row: RateRequest, today: string) {
  return row.date < today
    ? rateKey(row)
    : rateKey({ ...row, date: "latest-" + today });
}
const daily = z.object({
  date: dateSchema,
  base: z.string(),
  quote: z.string(),
  rate: z.number().positive(),
});
const decimalRate = new Intl.NumberFormat("en-US", {
  useGrouping: false,
  maximumFractionDigits: 8,
});

// Frankfurter v2 returns one dated observation per pair. A short lookback
// covers non-publishing days without substituting a later fixing or a 1:1 rate.
async function queryRates(
  job: Query,
  signal: AbortSignal,
  request: typeof fetch,
) {
  const { base, quote, latest, from, to } = job;
  const url = new URL("https://api.frankfurter.dev/v2/rates");
  url.searchParams.set("base", base);
  url.searchParams.set("quotes", quote);
  if (!latest) {
    url.searchParams.set("from", isoDay(from - maxRateAgeDays));
    url.searchParams.set("to", isoDay(to));
  }
  const response = await request(url, {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(6_000)]),
  });
  const rates = new Map<number, Observation>();
  // Valid ISO fund codes can be unsupported by this provider.
  if (response.status === 422) return rates;
  if (!response.ok) throw new Error("Rate provider unavailable");
  const rows = z
    .array(z.unknown())
    .max(100)
    .parse(await response.json());
  for (const row of rows) {
    const result = daily.safeParse(row);
    if (!result.success) continue;
    const data = result.data;
    if (data.base !== base || data.quote !== quote) continue;
    const rate = decimalRate.format(data.rate);
    if (decimal(rate)?.n)
      rates.set(dayNumber(data.date), { rate, observed: data.date });
  }
  return rates;
}

export async function referenceRates(
  requests: RateRequest[],
  signal: AbortSignal,
  request: typeof fetch = fetch,
): Promise<RateQuote[]> {
  signal.throwIfAborted();
  const today = new Date().toISOString().slice(0, 10);
  const unique = new Map(requests.map((r) => [rateKey(r), r]));
  const result = new Map<string, RateQuote>();
  const jobs: Query[] = [];
  // Bound each historical response to 90 calendar days plus the lookback.
  // All future transactions of the same pair share one latest query.
  for (const key of [...unique.keys()].sort()) {
    const request = unique.get(key)!;
    const { base, quote, date } = request;
    const latest = date >= today;
    const asOf = latest ? today : date;
    const cached = cache.get(cacheKey(request, today));
    if (cached && cached.expires > Date.now()) {
      result.set(key, { ...request, ...cached.value, source: "Frankfurter" });
      continue;
    }
    const day = dayNumber(asOf);
    const last = jobs.at(-1);
    if (
      last &&
      last.base === base &&
      last.quote === quote &&
      last.latest === latest &&
      day - last.from < 90
    ) {
      last.to = day;
      last.requests.push(request);
    } else {
      jobs.push({
        base,
        quote,
        latest,
        from: day,
        to: day,
        requests: [request],
      });
    }
  }

  const deadline = AbortSignal.any([signal, AbortSignal.timeout(15_000)]);
  let failed = false;
  async function worker() {
    while (!deadline.aborted) {
      const job = jobs.shift();
      if (!job) return;
      try {
        const observations = await queryRates(job, deadline, request);
        for (const row of job.requests) {
          const asOf = job.latest ? today : row.date;
          const day = dayNumber(asOf);
          for (let age = 0; age <= maxRateAgeDays; age++) {
            const value = observations.get(day - age);
            if (!value) continue;
            const key = cacheKey(row, today);
            cache.set(key, {
              value,
              expires: Date.now() + (job.latest ? 15 * 60_000 : 86_400_000),
            });
            if (cache.size > 1_000) cache.delete(cache.keys().next().value!);
            result.set(rateKey(row), {
              ...row,
              ...value,
              source: "Frankfurter",
            });
            break;
          }
        }
      } catch {
        failed = true;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, jobs.length) }, worker));
  signal.throwIfAborted();
  if ((failed || deadline.aborted) && !result.size)
    throw new Error("Rate provider unavailable");
  return [...result.values()];
}
