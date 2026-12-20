import { expect, test } from "vitest";
import { previewAction } from "../src/lib/agent-actions";
import { forecast } from "../src/lib/forecast";
import { sample, type Ledger } from "../src/lib/ledger";
import { original, type Scenario } from "../src/lib/scenarios";
import { purchaseProposal, stressTest } from "../src/lib/stress-test";
import { dayNumber, type Transaction } from "../src/lib/transactions";

const studio = sample();
const camera = original(studio);

function run(ledger: Ledger, plan: Scenario) {
  const result = stressTest(ledger, plan);
  if ("issue" in result) throw Error(result.issue);
  return result;
}

function review(ledger: Ledger, plan: Scenario, date: string) {
  const { action, question } = purchaseProposal(ledger, plan, date);
  const preview = previewAction(ledger, plan, action, question);
  if ("error" in preview) throw Error(preview.error);
  expect(preview.ledgerPatch).toBeUndefined();
  return { ...plan, ...preview.planPatch };
}

test("a six-day grace period and a March 20 purchase that covers all 15 payment dates", () => {
  const { payments, rows, protectedIndex } = run(studio, camera);
  expect(rows).toHaveLength(13);
  expect(payments).toHaveLength(15);
  expect(payments[0]).toBe("2027-03-05");
  expect(payments[14]).toBe("2027-03-19");
  expect(rows[0]).toMatchObject({ purchase: "2027-03-08", safeThrough: 6 });
  expect(rows[0].points[6].gap).toBe(0n);
  // Rent debits before an invoice that lands the same day.
  expect(rows[0].points[7]).toMatchObject({
    firstBreach: 12,
    gap: 110000n,
    low: -30000n,
    lowDay: 12,
    cause: "Rent",
  });
  expect(rows[0].points[14]).toEqual(rows[0].points[7]);
  expect(rows[11].points[14].gap).toBe(110000n);
  expect(rows[protectedIndex]).toMatchObject({
    purchase: "2027-03-20",
    safeThrough: 14,
  });
  expect(rows[protectedIndex].points[14].low).toBe(90000n);
  expect(review(studio, camera, rows[protectedIndex].purchase)).toEqual({
    ...camera,
    purchase: 20,
  });
  expect(camera).toEqual(original(studio));
});

test("sample dates end in March, and the current plan can already be short", () => {
  const household = sample("Household");
  const plan = { ...original(household), invoice: 29, purchase: 29 };
  const { rows, payments, protectedIndex } = run(household, plan);
  expect(rows).toHaveLength(3);
  expect(payments).toEqual(["2027-03-29", "2027-03-30", "2027-03-31"]);
  expect(rows[0].safeThrough).toBe(-1);
  expect(protectedIndex).toBe(-1);
  const end = run(studio, { ...camera, invoice: 31, purchase: 31 });
  expect(end.rows[0].points).toHaveLength(1);
  expect(end.protectedIndex).toBe(-1);
});

test("the earliest date can be beyond the first thirteen purchase dates", () => {
  const early = run(studio, { ...camera, purchase: 1 });
  expect(early.rows[12].purchase).toBe("2027-03-13");
  expect(early.rows[early.protectedIndex].purchase).toBe("2027-03-20");
  expect(early.rows.at(-1)?.points.every((point) => point.gap === 0n)).toBe(
    true,
  );
});

test("other planned purchases stay in the calculation and survive date approval", () => {
  const plan = {
    ...camera,
    basket: [{ name: "Lens", date: "2027-03-10", amount: 10000n, fixed: true }],
  };
  const grid = run(studio, plan);
  expect(grid.rows[0].points.at(-1)?.gap).toBe(120000n);
  const row = grid.rows[grid.protectedIndex];
  expect(row.points.at(-1)?.low).toBe(80000n);
  expect(review(studio, plan, row.purchase)).toEqual({ ...plan, purchase: 20 });
  expect(
    run(studio, { ...plan, basket: [{ ...plan.basket[0], amount: 10001n }] })
      .protectedIndex,
  ).toBe(-1);
});

test("a locked purchase has one row and an advance stays available before the remainder", () => {
  const split = { ...camera, invoice: 19, early: 100000n, locked: true };
  const result = run(studio, split);
  expect(result.rows).toHaveLength(1);
  expect(result.advance).toMatchObject({
    amount: 100000n,
    currency: "EUR",
    day: 11,
  });
  expect(result.payments).toHaveLength(13);
  expect(result.protectedIndex).toBe(0);
  expect(result.rows[0].points.at(-1)).toMatchObject({ gap: 0n, low: 80000n });
  expect(run(studio, { ...split, early: 99999n }).protectedIndex).toBe(-1);
  expect(stressTest(studio, { ...split, early: 300000n })).toHaveProperty(
    "issue",
  );
  const proposed = purchaseProposal(studio, split, "2027-03-20");
  expect(
    previewAction(studio, split, proposed.action, proposed.question),
  ).toHaveProperty("error");
});

const invoice: Transaction = {
  id: "selected",
  label: "Client",
  status: "planned",
  source: "Manual",
  kind: "invoice",
  amount: 40000n,
  currency: "EUR",
  rate: "1.25",
  date: "2027-12-19",
};
const personal: Ledger = {
  ...sample("Personal"),
  opening: 90000n,
  reserve: 80000n,
  transactions: [
    { ...invoice, id: "other", amount: 1000n, date: "2027-12-18" },
    invoice,
  ],
};
const budget: Scenario = {
  ...original(personal),
  price: 30500n,
  personal: {
    spendOn: "2027-12-25",
    paymentId: "selected",
    payOn: "2027-12-21",
    advance: { date: "2027-12-20", amount: 10000n },
  },
};

test("Personal uses the selected receipt's current date, preserves the split and crosses years", () => {
  const { rows, payments, protectedIndex, advance } = run(personal, budget);
  expect(payments[0]).toBe("2027-12-21");
  expect(payments.at(-1)).toBe("2028-01-04");
  expect(advance?.day).toBe(dayNumber("2027-12-20"));
  expect(rows[0].safeThrough).toBe(3);
  expect(rows[0].points.at(-1)?.gap).toBe(6750n);
  expect(rows[protectedIndex].purchase).toBe("2028-01-05");
  const changed = review(personal, budget, rows[protectedIndex].purchase);
  expect(changed).toEqual({
    ...budget,
    personal: { ...budget.personal, spendOn: "2028-01-05" },
  });
  const approved = forecast(personal, changed);
  if (approved.blocked) throw Error("missing rate");
  expect(approved.series.find((x) => x.id === "tx:selected")?.day).toBe(
    dayNumber("2027-12-21"),
  );
  expect(approved.lowest.balance).toBe(rows[protectedIndex].points[0].low);
});

test("an empty plan, missing quote, settled or paused payment cannot give a reassuring result", () => {
  expect(stressTest(personal, original(personal))).toHaveProperty("issue");
  for (const patch of [
    { rate: undefined },
    { status: "settled" as const },
    { transferCandidate: true },
  ]) {
    const ledger = { ...personal, transactions: [{ ...invoice, ...patch }] };
    expect(stressTest(ledger, budget)).toHaveProperty("issue");
  }
  const leave = { start: invoice.date, end: invoice.date };
  expect(
    stressTest(personal, {
      ...budget,
      personal: { ...budget.personal, planning: { leave } },
    }),
  ).toHaveProperty("issue");
});

test("Personal proposals and forecasts stop at the last supported calendar day", () => {
  const ledger = {
    ...personal,
    transactions: [{ ...invoice, date: "2199-12-30" }],
  };
  const plan = { ...budget, personal: { spendOn: "2199-12-31" } };
  const { rows, payments } = run(ledger, plan);
  expect(rows).toHaveLength(1);
  expect(payments).toEqual(["2199-12-30", "2199-12-31"]);
});
