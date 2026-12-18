import { z } from "zod";
import { isCurrency } from "./currencies";
import { decimal } from "./money";
import {
  dateSchema,
  dayNumber,
  isoDay,
  type Transaction,
} from "./transactions";

// Anchor each month to the original day. February must not permanently
// move a January 31 payday to the 28th.
export function monthFrom(date: string, offset: number) {
  const [year, month, day] = date.split("-").map(Number);
  const last = new Date(Date.UTC(year, month + offset, 0));
  last.setUTCDate(Math.min(day, last.getUTCDate()));
  return last.toISOString().slice(0, 10);
}

export function defaultPlanningDates(rows: Transaction[]) {
  const start =
    rows
      .filter(adjustable)
      .map((row) => row.date)
      .sort()[0] ?? new Date().toISOString().slice(0, 10);
  const next = monthFrom(start, 1);
  return {
    start,
    end: next > "2199-12-31" ? "2199-12-31" : isoDay(dayNumber(next) - 1),
  };
}

export const planningFocusSchema = z.enum([
  "fx",
  "leave",
  "hiring",
  "savings",
  "debt",
]);
const frequency = z.enum(["weekly", "biweekly", "monthly"]);
type Frequency = z.infer<typeof frequency>;
const amount = z.bigint().refine((n) => n > 0n && n < 10n ** 18n);
const dates = { start: dateSchema, end: dateSchema };
const ordered = ({ start, end }: { start: string; end: string }) =>
  start <= end;
const limit = 600;

function payday(start: string, i: number, frequency: Frequency) {
  return frequency === "monthly"
    ? monthFrom(start, i)
    : isoDay(dayNumber(start) + i * (frequency === "weekly" ? 7 : 14));
}

// Check the first excluded instalment instead of silently truncating a plan.
function bounded(start: string, end: string, frequency: Frequency) {
  return (
    dateSchema.safeParse(start).success &&
    start <= end &&
    payday(start, limit, frequency) > end
  );
}

export const planningSchema = z.object({
  focus: planningFocusSchema.optional(),
  fx: z
    .object({
      ...dates,
      currency: z.string().refine(isCurrency),
      bps: z.number().int().min(-9999).max(10000),
    })
    .refine(ordered)
    .optional(),
  leave: z.object(dates).refine(ordered).optional(),
  hiring: z
    .object({
      ...dates,
      amount,
      frequency,
      firstPay: dateSchema.optional(),
      locked: z.boolean().optional(),
    })
    .refine(
      ({ start, firstPay = start, end, frequency }) =>
        start <= firstPay && bounded(firstPay, end, frequency),
    )
    .optional(),
  savings: z
    .object({ ...dates, amount })
    .refine(({ start, end }) => bounded(start, end, "monthly"))
    .optional(),
  debt: z
    .object({
      start: dateSchema,
      amount,
      months: z.number().int().min(1).max(limit),
      bps: z.number().int().min(0).max(10000),
    })
    .refine(
      ({ start, months }) =>
        dateSchema.safeParse(start).success &&
        months >= 1 &&
        months <= limit &&
        monthFrom(start, months - 1) <= "2199-12-31",
    )
    .optional(),
});
export type Planning = z.infer<typeof planningSchema>;
export type PlanningFocus = z.infer<typeof planningFocusSchema>;

export function adjustable(row: Transaction) {
  return (
    row.status === "planned" &&
    row.settlement === undefined &&
    !row.transferId &&
    !row.transferCandidate
  );
}

export function inWindow(date: string, window: { start: string; end: string }) {
  return date >= window.start && date <= window.end;
}

// Preserve the full product (8 decimal places in a quote plus 4 in a
// multiplier). Only the settlement in account minor units is rounded.
function stress(row: Transaction, currency: string, fx: Planning["fx"]) {
  if (
    !fx?.bps ||
    row.currency === currency ||
    row.currency !== fx.currency ||
    !row.rate ||
    !inWindow(row.date, fx)
  )
    return row;
  const rate = decimal(row.rate);
  if (!rate?.n) return row;
  const numerator = rate.n * BigInt(10000 + fx.bps);
  const denominator = rate.d * 10000n;
  const fraction = (numerator % denominator)
    .toString()
    .padStart(denominator.toString().length - 1, "0")
    .replace(/0+$/, "");
  const adjusted =
    (numerator / denominator).toString() + (fraction ? "." + fraction : "");
  return {
    ...row,
    rate: adjusted,
    quote: undefined,
    source:
      "FX scenario · " +
      fx.bps / 100 +
      "% on " +
      (row.quote?.source ?? "manual") +
      " " +
      row.rate,
  };
}

export type Instalment = {
  date: string;
  payment: bigint;
  interest?: bigint;
  remaining?: bigint;
};

function round(n: bigint, d: bigint) {
  return (n + d / 2n) / d;
}

// A fixed-rate existing balance. APR is in basis points, so dividing
// by 120,000 gives one month's interest. Reconcile rounding at payoff.
export function debtSchedule(debt: NonNullable<Planning["debt"]>) {
  const { start, amount, months, bps } = debt;
  const rate = BigInt(bps);
  const scale = 120000n;
  const factor = (scale + rate) ** BigInt(months);
  const regular = rate
    ? round(amount * rate * factor, scale * (factor - scale ** BigInt(months)))
    : round(amount, BigInt(months));
  const result: Instalment[] = [];
  let remaining = amount;
  for (let i = 0; i < months && remaining; i++) {
    const interest = round(remaining * rate, scale);
    const due = remaining + interest;
    const payment = i === months - 1 || regular > due ? due : regular;
    remaining = due - payment;
    if (payment)
      result.push({ date: monthFrom(start, i), payment, interest, remaining });
  }
  return result;
}

export function schedule(
  plan: Planning,
  item: "savings" | "hiring" | "debt",
): Instalment[] {
  if (item === "debt") return plan.debt ? debtSchedule(plan.debt) : [];
  const settings = plan[item];
  if (!settings) return [];
  const payroll = item === "hiring" ? plan.hiring : undefined;
  const first = payroll?.firstPay ?? settings.start;
  const frequency = payroll?.frequency ?? "monthly";
  const dates: string[] = [];
  for (let i = 0; i < limit; i++) {
    const date = payday(first, i, frequency);
    if (date > settings.end) break;
    dates.push(date);
  }
  if (payroll) return dates.map((date) => ({ date, payment: payroll.amount }));
  // Spread indivisible minor units over the earliest deposits.
  let remaining = settings.amount;
  return dates
    .map((date, i) => {
      const count = BigInt(dates.length - i);
      const payment = (remaining + count - 1n) / count;
      remaining -= payment;
      return { date, payment, remaining };
    })
    .filter((row) => row.payment > 0n);
}

export function applyPlanning(
  rows: Transaction[],
  currency: string,
  planning?: Planning,
): Transaction[] {
  if (!planning) return rows;
  const result: Transaction[] = [];
  for (const row of rows) {
    if (!adjustable(row)) {
      result.push(row);
      continue;
    }
    if (planning.leave && row.amount > 0n && inWindow(row.date, planning.leave))
      continue;
    result.push(stress(row, currency, planning.fx));
  }
  const ids = new Set(rows.map((row) => row.id));
  const labels = {
    hiring: "Payroll",
    savings: "Savings contribution",
    debt: "Debt payment",
  };
  for (const key of ["hiring", "savings", "debt"] as const) {
    for (const { date, payment } of schedule(planning, key)) {
      let id = "scenario:" + key + ":" + date;
      while (ids.has(id)) id += "-";
      ids.add(id);
      result.push({
        id,
        date,
        label: labels[key],
        currency,
        amount: -payment,
        kind: "expense",
        status: "planned",
        source: "Future plans · Scenario only",
      });
    }
  }
  return result;
}
