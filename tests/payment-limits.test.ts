import { test, expect } from "vitest";
import { forecast } from "../src/lib/forecast";
import {
  previewRenewals,
  solveAdvance,
  applyClientLimit,
} from "../src/lib/advance";
import {
  ask,
  previewDecision,
  initial,
  updateLedger,
  serializeStore,
  parseStore,
  duplicate,
} from "../src/lib/tools";
import { clientLimit, original } from "../src/lib/scenarios";
import { layout } from "../src/lib/layout-language";
import { offerLimit } from "../src/lib/solver";
import { formPreview } from "../src/lib/dashboard-form";
import { adopt, checkpoint, restorePoint } from "../src/lib/history";
import type { Transaction } from "../src/lib/transactions";

const invoice: Transaction = {
  id: "inv",
  label: "Acme invoice",
  amount: 240000n,
  currency: "USD",
  kind: "invoice",
  date: "2027-04-05",
  status: "planned",
  source: "project.csv",
};
const renewal: Transaction = {
  ...invoice,
  id: "renew",
  label: "Optional software",
  date: "2027-04-09",
  amount: -25000n,
  kind: "subscription",
};
const lease: Transaction = {
  ...invoice,
  id: "bill",
  label: "Lease",
  date: "2027-04-12",
  amount: -170000n,
  kind: "bill",
};
const book = initial();
const w = updateLedger(book.Personal, {
  opening: 130000n,
  transactions: [invoice, renewal, lease],
});
const l = w.ledger;
const plan = {
  ...original(l),
  personal: {
    paymentId: invoice.id,
    payOn: "2027-04-19",
    advance: { date: "2027-04-11", amount: 65000n },
  },
};
const collection = layout("collection");
const t = { ...w.tools[0], plan, code: collection };
const q =
  "The client can only advance $500. Explain why that does or does not work.";
const next = ask(t, q, collection, l)!;

test("10,000 synthetic splits agree with a separate cash and cap calculation", () => {
  // Same-currency cases permit a direct calculation without the forecast,
  // rate conversion, or search. Include zero and exact-boundary caps.
  for (let i = 0; i < 10000; i++) {
    const currency = ["JPY", "USD", "KWD"][i % 3];
    const reserve = BigInt(i % 211);
    const cash = BigInt((i * 3191) % 45001);
    const shortage = 1n + BigInt((i * 7919) % 72001);
    const total = shortage + BigInt((i * 5197) % 100003);
    const cap = [0n, shortage - 1n, shortage, total, total / 2n][i % 5];
    const row = { ...invoice, currency, amount: total };
    const ledger = {
      ...l,
      accountCurrency: currency,
      opening: reserve + cash,
      reserve,
      transactions: [row, { ...lease, currency, amount: -(cash + shortage) }],
    };
    const check = solveAdvance(ledger, {
      ...original(ledger),
      personal: {
        paymentId: row.id,
        payOn: "2027-04-19",
        limits: [{ paymentId: row.id, currency, amount: cap }],
      },
    });
    const gap =
      check?.atLimit && !check.atLimit.blocked ? check.atLimit.gap : 0n;
    if (
      !check ||
      check.amount !== shortage ||
      check.remainder !== total - shortage ||
      check.less.gap !== 1n ||
      check.result.lowest.balance !== reserve ||
      gap !== (cap < shortage ? shortage - cap : 0n)
    )
      throw new Error("Split mismatch in synthetic case " + i);
  }
}, 20000);

test("an explanation with new terms uses the cap, a plain why leaves those terms alone", () => {
  expect(next.plan.personal?.advance?.amount).toBe(50000n);
  expect(clientLimit(next.plan, invoice)).toBe(50000n);
  expect(previewDecision(t, q, collection, l)?.plan).toEqual(next.plan);
  expect(forecast(l, next.plan)).toMatchObject({ gap: 15000n, final: 175000n });
  expect(ask(next, "Why does this work?", collection, l)?.plan).toEqual(
    next.plan,
  );
  expect(
    ask(t, q.replace("$500", "$0"), collection, l)?.plan.personal?.advance,
  ).toBeUndefined();
  expect(plan.personal.advance.amount).toBe(65000n);
  for (const input of [
    "$500 or $600",
    "€500",
    "$500.003",
    "$500. Explain why $650 fails",
    "$2,401",
    "-$1",
  ]) {
    expect(ask(t, q.replace("$500", input), collection, l), input).toBeNull();
  }
  expect(ask(t, q, layout("budget"), l)).toBeNull();
  expect(ask(t, q.replace("The client", "Unknown"), collection, l)).toBeNull();
});

test("the sample mixed prompt clamps the previously applied split and keeps its locks", () => {
  const s = book.Studio;
  const old = {
    ...s.tools[0],
    plan: { ...original(s.ledger), invoice: 19, locked: true, early: 100000n },
  };
  const result = ask(
    old,
    q.replace("$500", "€700"),
    layout("proof"),
    s.ledger,
  )!;
  expect(result.plan).toMatchObject({
    early: 70000n,
    cap: 70000n,
    locked: true,
  });
  expect(forecast(s.ledger, result.plan)).toMatchObject({ gap: 33000n });
});

test("limits follow invoice identity, persist through serialization and prevent over-limit form and offer edits", () => {
  const other = {
    ...invoice,
    id: "other",
    label: "Other invoice",
    date: "2027-04-25",
  };
  const ledger = { ...l, transactions: [...l.transactions, other] };
  const both = applyClientLimit(ledger, next.plan, other, 12345n);
  expect(clientLimit(both, other)).toBe(12345n);
  expect(clientLimit(both, invoice)).toBe(50000n);
  expect(clientLimit(t.plan, invoice)).toBeNull();
  const store = {
    ...book,
    Personal: { ...w, ledger, tools: [{ ...next, plan: both }] },
  };
  const loaded = parseStore(serializeStore(store)).Personal;
  expect(loaded.tools[0].plan.personal?.limits).toEqual(both.personal?.limits);
  expect(
    formPreview(l, next.plan, ["advance"], { advance: "500.01" }).errors
      .advance,
  ).toContain("$500");
  const over = {
    ...next.plan,
    personal: { ...next.plan.personal, advance: plan.personal.advance },
  };
  expect(offerLimit(l, over).kind).toBe("invalid");
  expect(
    ask(next, "Client can pay $650 early.", layout("counter"), l),
  ).toBeNull();
  const removed = updateLedger(loaded, {
    transactions: [other, lease, renewal],
  });
  expect(clientLimit(removed.tools[0].plan, invoice)).toBeNull();
  expect(clientLimit(removed.tools[0].plan, other)).toBe(12345n);
});

test("a restore and an adopted copy cannot override a newer client limit", () => {
  const active = { ...w, tools: [next] };
  const previous = checkpoint(w, t, "saved", "Before cap").restores![0];
  const restored = restorePoint(active, next, previous)!;
  expect(clientLimit(restored.plan, invoice)).toBe(50000n);
  expect(restored.plan.personal?.advance?.amount ?? 0n).toBeLessThanOrEqual(
    50000n,
  );
  const copy = duplicate({ ...w, tools: [t] }, t);
  copy.tools[0] = next;
  expect(adopt(copy, copy.tools[1])).toBeNull();
});

test("only upcoming eligible subscriptions which solve every posting are suggested", () => {
  const today = "2027-04-01";
  function options(row: Transaction) {
    const ledger = { ...l, transactions: [invoice, lease, row] };
    const needed = solveAdvance(ledger, next.plan)!;
    return previewRenewals(ledger, next.plan, needed, today);
  }
  const choices = options(renewal);
  expect(choices).toHaveLength(1);
  expect(choices[0].amount).toBe(40000n);
  expect(choices[0].plan.personal?.skipped).toEqual(["renew"]);
  expect(next.plan.personal?.skipped).toBeUndefined();
  for (const patch of [
    { kind: "bill" as const },
    { status: "settled" as const },
    { transferCandidate: true },
    { date: "2027-03-31" },
  ])
    expect(options({ ...renewal, ...patch })).toEqual([]);
  const short = { ...l, opening: 100000n };
  expect(
    previewRenewals(short, next.plan, solveAdvance(short, next.plan)!, today),
  ).toEqual([]);
});

test("the cap and the cash gap use different currencies", () => {
  const ledger = {
    ...l,
    transactions: [
      { ...invoice, currency: "EUR", rate: "1.10" },
      lease,
      renewal,
    ],
  };
  const changed = ask(t, q.replace("$500", "€500"), collection, ledger)!;
  expect(solveAdvance(ledger, changed.plan)).toMatchObject({
    limit: 50000n,
    amount: 59091n,
    atLimit: { gap: 10000n },
  });
});
