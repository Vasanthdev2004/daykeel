import { afterEach, expect, test, vi } from "vitest";
import { balanceOn, forecast } from "../src/lib/forecast";
import { sample, type Ledger } from "../src/lib/ledger";
import { blocks, layout, program, validate } from "../src/lib/layout-language";
import { original } from "../src/lib/scenarios";
import { maximumPrice } from "../src/lib/solver";
import {
  answer,
  ask,
  displayCode,
  duplicate,
  initial,
  load,
  previewDecision,
  save,
  updateLedger,
  workspace,
  type Workspace,
} from "../src/lib/tools";
import {
  dayNumber,
  isoDay,
  receipt,
  transactionsSchema,
  type Transaction,
} from "../src/lib/transactions";

const deposit: Transaction = {
  id: "deposit",
  date: "2027-12-28",
  label: "Deposit",
  amount: 50000n,
  currency: "USD",
  kind: "income",
  status: "settled",
  source: "Account statement · row 2",
};
const charge: Transaction = {
  ...deposit,
  id: "charge",
  date: "2027-12-29",
  label: "Software",
  amount: -1001n,
  currency: "KWD",
  rate: "3.25",
  kind: "expense",
  source: "Account statement · row 3",
};
const invoice: Transaction = {
  ...deposit,
  id: "client",
  date: "2027-12-30",
  label: "Project",
  amount: 40000n,
  currency: "EUR",
  rate: "1.10",
  kind: "invoice",
  status: "planned",
  source: "Invoice 20",
};
const bill: Transaction = {
  ...deposit,
  id: "rent",
  date: "2028-01-03",
  label: "Office lease",
  amount: -80000n,
  kind: "bill",
  status: "planned",
  source: "Manual entry",
};
const transactions = [bill, invoice, deposit, charge];
const patch = { opening: 40000n, reserve: 20000n, transactions };
const ledger: Ledger = { ...sample("Personal"), ...patch };

function posted(l: Ledger, plan = original(l)) {
  const result = forecast(l, plan);
  if (result.blocked) throw Error(result.blocked.id);
  return result;
}
function tool(w: Workspace, id: string) {
  return w.tools.find((t) => t.id === id)!;
}
function pins() {
  const w = updateLedger(workspace("Personal"), patch);
  return { ...w, tools: w.tools.map((t) => ({ ...t, pinned: true })) };
}

test("Personal starts empty and orders real settlements across years, using each row's own rate", () => {
  const empty = sample("Personal");
  expect(posted(empty).series.map((row) => row.id)).toEqual(["opening"]);
  const data = posted(ledger);
  expect(data.series.map((row) => [row.id, row.delta, row.balance])).toEqual([
    ["opening", 40000n, 40000n],
    ["tx:deposit", 50000n, 90000n],
    ["tx:charge", -325n, 89675n],
    ["tx:client", 44000n, 133675n],
    ["tx:rent", -80000n, 53675n],
  ]);
  expect(data.breach).toBeNull();
  expect(data.series[2]).toMatchObject({
    source: charge.source,
    currency: "KWD",
    amount: -1001n,
    protected: true,
  });
  expect(data.series[4].protected).toBe(true);
  expect(balanceOn(data.series, dayNumber("2028-01-01"))).toBe(133675n);
  expect(posted({ ...ledger, rates: { eur: "0.25", jpy: "50" } })).toEqual(
    data,
  );
});

test("only planned receipts can move, and a late payment affects the first shortfall without changing the ledger", () => {
  const w = updateLedger(workspace("Personal"), patch);
  const t = tool(w, "timing");
  const copy = duplicate(w, t, "Late client");
  const changed = ask(
    tool(copy, copy.active),
    "What if my client pays two weeks late?",
    layout("collection"),
    copy.ledger,
  )!;
  expect(changed.plan.personal).toMatchObject({
    paymentId: invoice.id,
    payOn: "2028-01-13",
  });
  const delayed = posted(copy.ledger, changed.plan);
  expect(delayed).toMatchObject({
    final: 53675n,
    gap: 10325n,
    breach: { id: "tx:rent", day: dayNumber(bill.date), balance: 9675n },
  });
  expect(delayed.series.at(-1)).toMatchObject({
    id: "tx:client",
    status: "conditional",
    transaction: { date: "2027-12-30", status: "planned" },
  });
  expect(invoice.date).toBe("2027-12-30");
  expect(t.plan.personal).toEqual({});
  expect(posted(w.ledger, t.plan).breach).toBeNull();
  expect(receipt(transactions, deposit.id)).toBeUndefined();
  expect(receipt(transactions, bill.id)).toBeUndefined();
});

test("a missing native quote blocks the same payment in the forecast, spending tool and verdict", () => {
  const missing = {
    ...ledger,
    transactions: [bill, invoice, deposit, { ...charge, rate: undefined }],
  };
  const t = tool(workspace("Personal"), "limit");
  expect(forecast(missing, t.plan)).toEqual({
    blocked: expect.objectContaining({
      id: "tx:charge",
      label: "Software",
      currency: "KWD",
      source: charge.source,
    }),
  });
  expect(maximumPrice(missing, t.plan)).toBeNull();
  expect(answer(missing, t).summary).toContain("Software");
  expect(maximumPrice(ledger, t.plan)).toBe(33675n);
});

test("purchase capacity includes settled cash first and protects every later commitment to the cent", () => {
  const sameDay: Ledger = {
    ...ledger,
    transactions: [
      { ...invoice, date: deposit.date },
      { ...bill, date: deposit.date },
      deposit,
    ],
    reserve: 10000n,
  };
  const before = { ...original(sameDay), personal: { spendOn: deposit.date } };
  expect(maximumPrice(sameDay, before)).toBe(0n);
  const risk = posted(sameDay, { ...before, price: 1n });
  expect(risk.breach).toMatchObject({ id: "purchase", balance: 9999n });
  expect(risk.final).toBe(53999n);
  expect(
    maximumPrice(sameDay, { ...before, personal: { spendOn: "2027-12-29" } }),
  ).toBe(44000n);
  const plan = { ...original(ledger), personal: { spendOn: "2027-12-29" } };
  const limit = maximumPrice(ledger, plan)!;
  expect(limit).toBe(33675n);
  expect(posted(ledger, { ...plan, price: limit }).lowest.balance).toBe(
    ledger.reserve,
  );
  expect(posted(ledger, { ...plan, price: limit + 1n }).breach?.balance).toBe(
    ledger.reserve - 1n,
  );
  expect(maximumPrice({ ...ledger, reserve: 40001n }, plan)).toBeNull();
});

test("only a changed answer gets a notice, and restoring the reviewed answer clears it", () => {
  const w = pins();
  const later = {
    ...deposit,
    id: "gift",
    date: "2028-02-12",
    label: "Gift",
    amount: 1000n,
  };
  const added = updateLedger(w, { transactions: [...transactions, later] });
  const changed = tool(added, "purchase");
  expect(changed.prior).toMatchObject({
    summary: "$536.75 closing balance",
    rowId: "gift",
  });
  expect(changed.prior?.source).toContain("Gift");
  expect(validate(displayCode(changed, added.ledger))).toContain(blocks.change);
  for (const id of ["limit", "subscriptions"]) {
    const clean = tool(added, id);
    expect(clean.seen).toBe(added.ledger.revision);
    expect(clean.prior).toBeUndefined();
    expect(displayCode(clean, added.ledger)).not.toContain(blocks.change);
  }
  const renamed = updateLedger(added, {
    transactions: [...transactions, { ...later, label: "Family gift" }],
  });
  expect(tool(renamed, "purchase").prior).toEqual(changed.prior);
  const restored = updateLedger(renamed, { transactions });
  expect(tool(restored, "purchase")).toMatchObject({
    seen: restored.ledger.revision,
    prior: undefined,
  });
  expect(tool(w, "purchase").prior).toBeUndefined();
});

test("receipt and skip overrides are cleaned up when their source rows are settled or removed", () => {
  const renewal: Transaction = { ...bill, id: "music", kind: "subscription" };
  const w = updateLedger(workspace("Personal"), {
    transactions: [invoice, renewal],
  });
  const timing = tool(w, "timing");
  timing.plan.personal = {
    paymentId: invoice.id,
    payOn: "2028-01-26",
    skipped: [renewal.id],
  };
  for (const rows of [
    [],
    [invoice, renewal].map((tx) => ({ ...tx, status: "settled" as const })),
  ]) {
    const next = updateLedger(w, { transactions: rows });
    const { paymentId, payOn, skipped } = tool(next, "timing").plan.personal!;
    expect(paymentId).toBeUndefined();
    expect(payOn).toBeUndefined();
    expect(skipped).toEqual([]);
  }
  expect(timing.plan.personal.paymentId).toBe(invoice.id);
});

test("Personal layout edits keep date and price overrides while swapping controls and filtering invented IDs", () => {
  const t = tool(workspace("Personal"), "purchase");
  const base = ask(t, "Show my ledger", layout("ledger"), ledger)!;
  const edit =
    'root = Decision([verdict, budget, chart])\nbudget = SpendingLimit("account")';
  const q = "Could I spend USD 1,222.95 on 2028-02-29?";
  const preview = previewDecision(base, q, edit, ledger)!;
  const budget = ask(base, q, edit, ledger)!;
  expect(preview).toEqual(budget);
  expect(budget).toMatchObject({
    code: layout("budget"),
    plan: { price: 122295n, personal: { spendOn: "2028-02-29" } },
  });
  const follow =
    'root = Decision([verdict, subscriptions, chart])\nsubscriptions = SubscriptionWatch("subscriptions")';
  const watch = ask(budget, "Show my recurring charges", follow, ledger)!;
  expect(watch.code).toBe(layout("subscriptions"));
  expect(watch.plan).toEqual(budget.plan);
  expect(
    ask(base, q, edit.replace('"account"', '"someone-else"'), ledger),
  ).toBeNull();
  expect(ask(base, q, edit.replace('"account"', "2200"), ledger)).toBeNull();
  expect(ask(t, q, layout("split"), ledger)).toBeNull();
  expect(
    ask(initial().Studio.tools[0], q, layout("ledger"), ledger),
  ).toBeNull();
  expect(
    ask(t, "Can I spend $150 on 2027-02-29?", layout("budget"), ledger),
  ).toBeNull();
});

test("signed rows, kinds, IDs, source dates and leap days are validated at the store boundary", () => {
  expect(transactionsSchema.safeParse(transactions).success).toBe(true);
  for (const invalid of [
    { ...bill, amount: 0n },
    { ...invoice, amount: -1n },
    { ...charge, amount: 1n },
    { ...charge, rate: "0" },
    { ...charge, currency: "XXX" },
    { ...invoice, date: "2027-02-29" },
    { ...bill, id: deposit.id },
  ])
    expect(transactionsSchema.safeParse([deposit, invalid]).success).toBe(
      false,
    );
  expect(isoDay(dayNumber("2028-02-28") + 1)).toBe("2028-02-29");
  expect(isoDay(dayNumber("2028-02-28") + 2)).toBe("2028-03-01");
});

test("a zero delay cannot move a receipt later", () => {
  const t = tool(workspace("Personal"), "timing");
  const simulated = ask(
    t,
    "My client pays 0 days late.",
    layout("collection"),
    ledger,
  );
  expect(simulated?.plan.personal?.payOn ?? invoice.date).toBe(invoice.date);
});

test("a sentence-ending period does not drop the proposed price", () => {
  const t = tool(workspace("Personal"), "limit");
  const simulated = ask(
    t,
    "I plan to spend $125.25.",
    layout("budget"),
    ledger,
  );
  expect(simulated?.plan.price).toBe(12525n);
});

test("a non-USD account prices purchases and commitments in native account units and locks that choice after entry", () => {
  const jpy = updateLedger(workspace("Personal"), { accountCurrency: "JPY" });
  const loaded = updateLedger(jpy, {
    opening: 1000n,
    reserve: 250n,
    transactions: [
      { ...deposit, amount: 1000n, rate: "150" },
      { ...bill, amount: -300n, currency: "JPY" },
    ],
  });
  const l = loaded.ledger;
  const budget = tool(loaded, "limit");
  expect(posted(l).final).toBe(2200n);
  expect(maximumPrice(l, budget.plan)).toBe(1950n);
  expect(answer(l, budget).summary).toContain("¥1,950");
  const purchase = ask(budget, "Can I spend JPY 1,950?", layout("budget"), l)!;
  expect(purchase.plan.price).toBe(1950n);
  expect(posted(l, purchase.plan).final).toBe(250n);
  expect(posted(l, { ...purchase.plan, price: 1951n }).breach?.balance).toBe(
    249n,
  );
  expect(ask(budget, "Can I spend JPY 2.50?", layout("budget"), l)).toBeNull();
  expect(ask(budget, "Can I spend $50?", layout("budget"), l)).toBeNull();
  expect(
    updateLedger(loaded, { accountCurrency: "USD" }).ledger.accountCurrency,
  ).toBe("JPY");
  expect(
    forecast({ ...l, transactions: [deposit] }, budget.plan).blocked?.id,
  ).toBe("tx:deposit");
});

test("different dates in a combined tool never silently collapse to one date", () => {
  const t = tool(workspace("Personal"), "timing");
  const simulated = ask(
    t,
    "Spend $100 on 2028-01-02 if my client pays on 2028-01-15.",
    program(["verdict", "budget", "collection", "chart"]),
    ledger,
  );
  if (simulated)
    expect(simulated.plan.personal).toMatchObject({
      spendOn: "2028-01-02",
      payOn: "2028-01-15",
    });
});

afterEach(() => vi.unstubAllGlobals());
function storage() {
  const map = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    setItem: (key: string, value: string) => map.set(key, value),
    getItem: (key: string) => map.get(key) ?? null,
  });
  return map;
}

test("the existing v1 workspace without Personal or row fields upgrades in place", () => {
  const map = storage();
  const old = initial();
  old.current = "Household";
  old.Studio.tools[0].pinned = true;
  save(old);
  const key = "what-if.demo.v1";
  const legacy = JSON.parse(map.get(key)!);
  delete legacy.Personal;
  for (const w of [legacy.Studio, legacy.Household]) {
    delete w.ledger.accountCurrency;
    delete w.ledger.opening;
    delete w.ledger.transactions;
  }
  map.set(key, JSON.stringify(legacy));
  const upgraded = load();
  expect(upgraded.current).toBe("Household");
  expect(upgraded.Personal).toEqual(workspace("Personal"));
  expect(upgraded.Studio.ledger.accountCurrency).toBe("USD");
  expect(upgraded.Studio.tools[0].pinned).toBe(true);
  expect(posted(upgraded.Studio.ledger).final).toBe(300000n);
  expect(posted(upgraded.Household.ledger)).toEqual(
    posted(old.Household.ledger),
  );
});

test("signed BigInts survive reload, digit-like labels remain strings and a cross-workspace layout is rejected", () => {
  storage();
  const state = initial();
  state.current = "Personal";
  state.Personal = updateLedger(pins(), {
    opening: -1200n,
    transactions: [
      { ...charge, amount: -999999999999999999n, label: "-123n" },
      invoice,
    ],
  });
  save(state);
  expect(load()).toEqual(state);
  state.Personal.tools[0].code = layout("price");
  save(state);
  expect(() => load()).toThrow();
});
