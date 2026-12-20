import { dayNumber, firstDate, receipt } from "./transactions";
import { forecast, lowFromDebit, type Forecast } from "./forecast";
import { spaces, type Ledger } from "./ledger";
import { convert, settle, type Rates } from "./money";
import { advanceDay, clientLimit, type Scenario } from "./scenarios";

export function solve(ledger: Ledger, plan: Scenario) {
  if (ledger.space === "Personal") return { reason: "timing" as const };
  const check = (early: bigint) => forecast(ledger, { ...plan, early });
  const base = check(0n);
  if (base.blocked) return { reason: "missing" as const };
  if (!base.breach) return { reason: "safe" as const };
  if (plan.invoice <= advanceDay || base.breach.day <= advanceDay)
    return { reason: "timing" as const };
  const total = spaces[ledger.space].income;
  const cap = plan.cap ?? total;
  const invoice = base.series.findIndex((p) => p.id === "invoice");
  const deficit = base.series
    .slice(0, invoice)
    .reduce(
      (gap, p) =>
        ledger.reserve - p.balance > gap ? ledger.reserve - p.balance : gap,
      0n,
    );
  if (!deficit) return { reason: "timing" as const };
  // Only the pre-invoice test is monotone. The two rounded settlements
  // can change their combined value by a cent as the split moves.
  const cash = (n: bigint) => settle(n, "EUR", ledger.rates)!;
  let low = 0n,
    high = cap;
  if (cash(high) < deficit)
    return {
      reason: cap < total ? ("cap" as const) : ("insufficient" as const),
    };
  while (low < high) {
    const mid = (low + high) / 2n;
    if (cash(mid) >= deficit) high = mid;
    else low = mid + 1n;
  }
  const postGap = base.series
    .slice(invoice)
    .reduce(
      (gap, p) =>
        ledger.reserve - p.balance > gap ? ledger.reserve - p.balance : gap,
      -1n,
    );
  if (postGap > 1n) return { reason: "insufficient" as const };
  const needed = cash(total) + postGap;
  // Rare rounding boundary: verify candidates in rising order. The fixture
  // limits the whole invoice to 300,000 cents.
  while (low <= cap && cash(low) + cash(total - low) < needed) low++;
  if (low <= cap) {
    const result = check(low);
    if (!result.blocked && !result.breach) {
      const less = check(low - 1n);
      if (!less.blocked && less.breach)
        return {
          reason: "split" as const,
          early: low,
          remainder: total - low,
          result,
          less,
          proof: less.breach,
        };
    }
  }
  return { reason: "insufficient" as const };
}

// A purchase shifts every later balance by the same settled amount. Find the
// smallest available margin from its posting onward in the zero-price run.
function priceCeiling(
  ledger: Ledger,
  plan: Scenario,
  f: Extract<Forecast, { blocked: null }>,
) {
  if (ledger.space === "Personal") {
    const day = dayNumber(
      plan.personal?.spendOn ?? firstDate(ledger.transactions),
    );
    return lowFromDebit(f.series, day).balance - ledger.reserve;
  }
  const room =
    f.series
      .slice(f.series.findIndex((p) => p.id === "purchase"))
      .reduce((min, p) => (p.balance < min ? p.balance : min), f.final) -
    ledger.reserve;
  // The zero-price purchase already verified the quote.
  return sampleDebitLimit(room, "JPY", ledger.rates)!;
}

// Rounding the inverse quote can overspend. Instead, use one unit above the
// converted next USD cent as an upper bound, then test actual rounded debits.
export function sampleDebitLimit(
  room: bigint,
  unit: "EUR" | "JPY",
  rates: Rates,
) {
  const euros = unit === "EUR";
  const above = convert(
    room + 1n,
    "USD",
    unit,
    euros ? rates.eur : rates.jpy,
    euros,
  );
  if (above === null) return null;
  let low = 0n,
    high = above + 1n;
  while (low + 1n < high) {
    const mid = (low + high) / 2n;
    if (settle(mid, unit, rates)! <= room) low = mid;
    else high = mid;
  }
  return low;
}

export function maximumPrice(ledger: Ledger, plan: Scenario) {
  const f = forecast(ledger, { ...plan, early: 0n, price: 0n });
  return f.blocked || f.breach ? null : priceCeiling(ledger, plan, f);
}

/** Hold the proposed advance and all dates fixed while solving for price. */
export function offerLimit(ledger: Ledger, plan: Scenario) {
  if (plan.personal?.advance) {
    const row = receipt(ledger.transactions, plan.personal.paymentId);
    if (
      !row ||
      plan.personal.advance.amount > (clientLimit(plan, row) ?? row.amount)
    )
      return { kind: "invalid" as const };
  }
  if (
    ledger.space !== "Personal" &&
    plan.early > 0n &&
    (plan.invoice <= advanceDay ||
      plan.early > (plan.cap ?? spaces[ledger.space].income))
  )
    return { kind: "invalid" as const };
  const check = (price: bigint) => forecast(ledger, { ...plan, price });
  const zero = check(0n);
  if (zero.blocked) return { kind: "blocked" as const, blocked: zero.blocked };
  if (zero.breach)
    return {
      kind: "impossible" as const,
      result: { ...zero, breach: zero.breach },
    };

  const price = priceCeiling(ledger, plan, zero);
  const result = price === 0n ? zero : check(price);
  const more = check(price + 1n);
  if (result.blocked || result.breach || more.blocked || !more.breach)
    return { kind: "invalid" as const };
  return {
    kind: "limit" as const,
    price,
    result: { ...result, breach: null },
    more: { ...more, breach: more.breach },
  };
}
