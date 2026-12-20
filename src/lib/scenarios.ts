import { applyPlanning, type Planning } from "./planning";
import { spaces, type Entry, type Ledger } from "./ledger";

import {
  dayNumber,
  dateSchema,
  firstDate,
  receipt,
  type Transaction,
} from "./transactions";
import { z } from "zod";

export const basketLimit = 6;
export const basketSchema = z
  .array(
    z.object({
      name: z.string().trim().min(1).max(80),
      date: dateSchema,
      amount: z.bigint().refine((n) => n > 0n && n < 10n ** 18n),
      fixed: z.boolean().optional(),
    }),
  )
  .max(basketLimit);
export type BasketItem = z.infer<typeof basketSchema>[number];

export type PersonalPlan = {
  planning?: Planning;
  spendOn?: string;
  advance?: { date: string; amount: bigint };
  limits?: { paymentId: string; currency: string; amount: bigint }[];
  paymentId?: string;
  payOn?: string;
  skipped?: string[];
};
export type Scenario = {
  // Additional hypothetical purchases, in account minor units.
  basket?: BasketItem[];
  personal?: PersonalPlan;
  // Keep the original quote available when testing a counteroffer.
  offerBase?: { price: bigint; date?: string };
  invoice: number;
  purchase: number;
  price: bigint;
  locked: boolean;
  early: bigint;
  cap: bigint | null;
  baseRevision: number;
};
export const advanceDay = 11;

// An advance is a proposed split. A limit is a constraint on that receipt,
// including after the split is removed or a different receipt is selected.
export function clientLimit(plan: Scenario, row: Transaction) {
  const limit = plan.personal?.limits?.find(
    (v) => v.paymentId === row.id && v.currency === row.currency,
  );
  if (!limit) return null;
  return limit.amount < row.amount ? limit.amount : row.amount;
}

export function setClientLimit(
  plan: Scenario,
  row: Transaction,
  amount: bigint | null,
  date?: string,
): Scenario {
  const p = plan.personal;
  if (!p || (amount !== null && (amount < 0n || amount > row.amount)))
    return plan;
  const limits = (p.limits ?? []).filter((v) => v.paymentId !== row.id);
  if (amount !== null)
    limits.push({ paymentId: row.id, currency: row.currency, amount });
  const personal = {
    ...p,
    paymentId: row.id,
    limits: limits.length ? limits : undefined,
  };
  if (p.paymentId !== row.id) {
    delete personal.payOn;
    delete personal.advance;
  }
  const by = date ?? personal.advance?.date;
  if (
    amount !== null &&
    by &&
    by < (personal.payOn ?? row.date) &&
    (date || (personal.advance && personal.advance.amount > amount))
  ) {
    personal.advance = amount ? { amount, date: by } : undefined;
  }
  return { ...plan, personal };
}

export function original(ledger: Ledger): Scenario {
  return {
    ...(ledger.space === "Personal" ? { personal: {} } : {}),
    invoice: 5,
    purchase: 8,
    early: 0n,
    locked: false,
    price: spaces[ledger.space].price,
    cap: null,
    baseRevision: ledger.revision,
  };
}

export function tryDate(
  plan: Scenario,
  id: "invoice" | "purchase",
  day: number,
) {
  if (
    !Number.isInteger(day) ||
    day < 1 ||
    day > 31 ||
    (id === "purchase" && plan.locked)
  )
    return plan;
  return {
    ...plan,
    [id]: day,
    early: id === "invoice" && day <= advanceDay ? 0n : plan.early,
  };
}

/** Apply only scenario edits whose source transactions are still eligible.
 * Saved and active plans use the same test when the ledger changes. */
export function rebasePlan(
  ledger: Ledger,
  source: Scenario,
  target?: { amount: bigint; currency: string; date: string },
) {
  const plan = { ...source, baseRevision: ledger.revision };
  if (!source.personal) return { plan, pruned: false };
  const p = { ...source.personal };
  let pruned = false;
  if (p.limits) {
    const valid = new Map(ledger.transactions.map((row) => [row.id, row]));
    const kept = p.limits.filter(({ paymentId, currency }) => {
      const row = valid.get(paymentId);
      return row && row.currency === currency && receipt([row], paymentId);
    });
    if (kept.length !== p.limits.length) pruned = true;
    p.limits = kept.length ? kept : undefined;
  }
  const row = p.paymentId
    ? receipt(ledger.transactions, p.paymentId)
    : undefined;
  if (!row) {
    pruned = !!(p.paymentId || p.advance || p.payOn);
    if (pruned) delete plan.offerBase;
    delete p.paymentId;
    delete p.advance;
    delete p.payOn;
  } else if (
    p.advance &&
    (!target ||
      target.date !== row.date ||
      target.currency !== row.currency ||
      target.amount !== row.amount ||
      p.advance.amount > row.amount ||
      p.advance.amount > (clientLimit(source, row) ?? row.amount) ||
      p.advance.date >= (p.payOn ?? row.date))
  ) {
    delete plan.offerBase;
    delete p.advance;
    pruned = true;
  }
  if (p.skipped?.length) {
    const eligible = new Set(
      ledger.transactions
        .filter(
          (r) =>
            r.status === "planned" &&
            r.kind === "subscription" &&
            !r.transferId &&
            !r.transferCandidate,
        )
        .map((r) => r.id),
    );
    const kept = p.skipped.filter((id) => eligible.has(id));
    if (kept.length !== p.skipped.length) pruned = true;
    p.skipped = kept;
  }
  plan.personal = p;
  return { plan, pruned };
}

function basketEntries(ledger: Ledger, plan: Scenario): Entry[] {
  return (plan.basket ?? []).map((item, i) => ({
    id: `basket:${i}`,
    label: item.name,
    day:
      ledger.space === "Personal"
        ? dayNumber(item.date)
        : Number(item.date.slice(8)),
    amount: -item.amount,
    currency: ledger.accountCurrency,
    protected: !!item.fixed,
    status: "conditional",
    account: ledger.space,
    source: "Shopping basket",
  }));
}

export function entries(ledger: Ledger, plan: Scenario): Entry[] {
  if (ledger.space === "Personal") return personalEntries(ledger, plan);
  const { space, renewal } = ledger;
  const s = spaces[space];
  if (
    plan.early < 0n ||
    plan.early > (plan.cap ?? s.income) ||
    plan.early > s.income ||
    (plan.early && plan.invoice <= advanceDay) ||
    plan.price < 0n
  )
    throw Error("Invalid scenario");
  function row(
    id: Entry["id"],
    label: string,
    day: number,
    amount: bigint,
    currency: Entry["currency"],
  ): Entry {
    return {
      id,
      label,
      amount,
      currency,
      day,
      account: space,
      protected:
        id === "rent" ||
        id === "opening" ||
        id === "renewal" ||
        (id === "purchase" && plan.locked),
      source: space + "/" + (id === "advance" ? "invoice" : id),
      status:
        id === "opening"
          ? "settled"
          : id === "advance" || (id === "invoice" && plan.early)
            ? "conditional"
            : "planned",
    };
  }
  return [
    row("opening", "Opening balance", 1, s.opening, "USD"),
    row("purchase", s.item + " purchase", plan.purchase, -plan.price, "JPY"),
    row("rent", "Rent", 12, -s.rent, "USD"),
    ...(renewal ? [row("renewal", "Software renewal", 9, -20000n, "EUR")] : []),
    ...basketEntries(ledger, plan),
    ...(plan.early
      ? [row("advance", "Early payment", advanceDay, plan.early, "EUR")]
      : []),
    row(
      "invoice",
      plan.early ? "Remaining invoice" : s.payer,
      plan.invoice,
      s.income - plan.early,
      "EUR",
    ),
  ].sort((a, b) => a.day - b.day); // Stable order: opening, then debits before uncertain same-day receipts.
}

function personalEntries(ledger: Ledger, plan: Scenario): Entry[] {
  const rows = applyPlanning(
    ledger.transactions,
    ledger.accountCurrency,
    plan.personal?.planning,
  );
  const { spendOn, paymentId, payOn, skipped, advance } = plan.personal ?? {};
  const selected = receipt(ledger.transactions, paymentId);
  const purchaseDay = dayNumber(spendOn ?? firstDate(ledger.transactions));
  const account = ledger.space;
  // Settled records and bills are immutable in a scenario. A skipped renewal
  // is a proposed saving only, and never edits the source transaction.
  const items: Entry[] = [];
  for (const tx of rows) {
    if (
      tx.kind === "subscription" &&
      tx.status === "planned" &&
      skipped?.includes(tx.id)
    )
      continue;
    const moved = selected?.id === tx.id && payOn;
    const split =
      selected?.id === tx.id && paymentId === tx.id ? advance : undefined;
    if (
      split &&
      (split.date >= (moved || tx.date) ||
        split.amount < 0n ||
        split.amount > tx.amount)
    )
      throw Error("Invalid advance");
    if (split?.amount) {
      items.push({
        id: "advance",
        label: "Early payment",
        transaction: { ...tx, amount: split.amount },
        day: dayNumber(split.date),
        amount: split.amount,
        currency: tx.currency,
        account,
        source: tx.source,
        status: "conditional",
        protected: false,
      });
    }
    const amount = tx.amount - (split?.amount ?? 0n);
    items.push({
      id: `tx:${tx.id}`,
      transaction: split ? { ...tx, amount } : tx,
      label: split?.amount ? "Remaining " + tx.label : tx.label,
      day: dayNumber(moved || tx.date),
      currency: tx.currency,
      amount,
      account,
      protected: tx.status === "settled" || tx.kind === "bill",
      source: tx.source,
      status: moved || split?.amount ? "conditional" : tx.status,
    });
  }
  if (plan.price > 0n)
    items.push({
      id: "purchase",
      label: "Proposed purchase",
      day: purchaseDay,
      amount: -plan.price,
      currency: ledger.accountCurrency,
      protected: false,
      account,
      source: "Scenario",
      status: "conditional",
    });
  items.push(...basketEntries(ledger, plan));
  // A settled opening deposit on day one is available before proposed spending.
  const priority = (row: Entry) =>
    row.status === "settled" ? 0 : row.amount < 0n ? 1 : 2;
  items.sort((a, b) => a.day - b.day || priority(a) - priority(b));
  const start = Math.min(
    dayNumber(
      firstDate(ledger.transactions.length ? ledger.transactions : rows),
    ),
    items[0]?.day ?? purchaseDay,
  );
  items.unshift({
    id: "opening",
    label: "Opening balance",
    day: start,
    currency: ledger.accountCurrency,
    amount: ledger.opening,
    account,
    status: "settled",
    protected: true,
    source: "Account settings",
  });
  return items;
}
