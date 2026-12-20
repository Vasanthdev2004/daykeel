import { amountText } from "./currencies";
import { firstSpendDay, forecast } from "./forecast";
import type { Ledger } from "./ledger";
import type { Scenario } from "./scenarios";
import { dayNumber, isoDay, receipt } from "./transactions";

export type StressPoint = {
  low: bigint;
  lowDay: number;
  gap: bigint;
  firstBreach?: number;
  cause: string;
};

export type StressGrid = {
  payment: string;
  payments: string[];
  advance?: { amount: bigint; currency: string; day: number };
  rows: {
    purchase: string;
    points: StressPoint[];
    // Consecutive days, counting from the scheduled date. -1 means the
    // reserve breaks even when the payment is on time.
    safeThrough: number;
  }[];
  protectedIndex: number;
};

/** The samples count days within March. Personal uses absolute ledger days. */
function dates(from: number, count: number, personal: boolean) {
  const last = personal ? dayNumber("2199-12-31") : 31;
  return Array.from({ length: Math.min(count, last - from + 1) }, (_, i) =>
    personal
      ? isoDay(from + i)
      : "2027-03-" + String(from + i).padStart(2, "0"),
  );
}

/** Only the purchase can leave the preview. The payment date in a cell is
 * an assumption, never part of the change the user reviews. */
export function purchaseProposal(ledger: Ledger, plan: Scenario, date: string) {
  const amount = amountText(
    plan.price,
    ledger.space === "Personal" ? ledger.accountCurrency : "JPY",
  );
  return {
    action: { type: "purchase" as const, amount, date },
    question: "Test the purchase of " + amount + " on " + date,
  };
}

/** Test the whole plan for each pair. In particular, an invoice arriving on
 * the same day as a debit cannot cover that debit. Keep advance payments on
 * their own dates and move only the outstanding balance. */
export function stressTest(
  ledger: Ledger,
  plan: Scenario,
): StressGrid | { issue: string } {
  const base = forecast(ledger, plan);
  if (base.blocked)
    return {
      issue: `Add a rate for ${base.blocked.label} (${base.blocked.currency}) to test this plan.`,
    };
  const purchase = base.series.find((point) => point.id === "purchase");
  if (!purchase || !plan.price)
    return {
      issue:
        "Set a purchase amount and date in Spending limit to test when you can buy.",
    };
  const personal = ledger.space === "Personal";
  const selected = personal
    ? receipt(ledger.transactions, plan.personal?.paymentId)
    : undefined;
  const payment = base.series.find(
    (point) => point.id === (personal ? "tx:" + selected?.id : "invoice"),
  );
  if (!payment || (personal && !selected))
    return {
      issue:
        "Choose a planned incoming payment in Payment timing. It must be included in this plan.",
    };
  if (!payment.amount)
    return {
      issue:
        "The advance covers the entire payment. There is no balance left to delay.",
    };
  const advance = base.series.find((point) => point.id === "advance");
  const payments = dates(payment.day, 15, personal);
  const purchases = dates(purchase.day, plan.locked ? 1 : 13, personal);
  const trial = (buy: string, payOn: string): Scenario =>
    selected
      ? {
          ...plan,
          personal: {
            ...plan.personal,
            spendOn: buy,
            paymentId: selected.id,
            payOn,
          },
        }
      : {
          ...plan,
          purchase: Number(buy.slice(-2)),
          invoice: Number(payOn.slice(-2)),
        };

  // The first possible purchase may be weeks beyond the visible grid.
  // Find the earliest date that satisfies every column, then run that date
  // through the normal forecast below, just like each of the nearby dates.
  if (!plan.locked) {
    let earliest = purchase.day;
    for (const payOn of payments) {
      const without = forecast(ledger, {
        ...trial(purchases[0], payOn),
        price: 0n,
      });
      if (without.blocked || without.breach) {
        earliest = Infinity;
        break;
      }
      earliest = Math.max(
        earliest,
        firstSpendDay(without.series, ledger.reserve, -purchase.delta),
      );
    }
    if (
      earliest >= purchase.day + purchases.length &&
      earliest <= (personal ? dayNumber("2199-12-31") : 31)
    )
      purchases.push(...dates(earliest, 1, personal));
  }
  const rows: StressGrid["rows"] = [];
  for (const purchase of purchases) {
    const points: StressPoint[] = [];
    for (const payOn of payments) {
      const f = forecast(ledger, trial(purchase, payOn));
      if (f.blocked)
        return {
          issue: "Add the missing exchange rate for " + f.blocked.label + ".",
        };
      points.push({
        low: f.lowest.balance,
        lowDay: f.lowest.day,
        gap: f.gap,
        firstBreach: f.breach?.day,
        cause: f.lowest.label,
      });
    }
    const firstUnsafe = points.findIndex((point) => point.gap > 0n);
    rows.push({
      purchase,
      points,
      safeThrough: (firstUnsafe < 0 ? points.length : firstUnsafe) - 1,
    });
  }
  return {
    payment: payment.label,
    payments,
    advance: advance && {
      amount: advance.amount,
      currency: advance.currency,
      day: advance.day,
    },
    rows,
    protectedIndex: rows.findIndex(
      (row) => row.safeThrough === payments.length - 1,
    ),
  };
}
