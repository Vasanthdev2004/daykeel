import { expect, test } from "vitest";
import { interpret } from "../src/lib/instructions";
import { sample, type Ledger } from "../src/lib/ledger";
import { layout, program, type View } from "../src/lib/layout-language";
import { original, type Scenario } from "../src/lib/scenarios";
import { forecast } from "../src/lib/forecast";
import { maximumPrice } from "../src/lib/solver";
import type { Transaction } from "../src/lib/transactions";

const studio = sample();
const base = original(studio);
const late = { ...base, invoice: 19, early: 100000n };
function edit(q: string, plan = base, view: View = "options") {
  return interpret(q, layout(view), plan, studio);
}

test("an invoice delay and purchase edit bind to separate clauses", () => {
  expect(
    edit(
      "Wait until March 22 to buy the camera if my client pays two weeks late.",
    ),
  ).toMatchObject({
    invoice: 19,
    purchase: 22,
    locked: false,
  });
  expect(
    edit("Postpone the purchase by one week. Move the invoice to 23rd March."),
  ).toMatchObject({
    invoice: 23,
    purchase: 15,
  });
  expect(
    edit("Delay the camera 3 days and push the client payment back by 6 days."),
  ).toMatchObject({
    invoice: 11,
    purchase: 11,
  });
  expect(edit("The invoice arrives on March twenty-first.")?.invoice).toBe(21);
  expect(edit("Client pays on the 22nd.")?.invoice).toBe(22);
  expect(edit("The invoice is delayed by ten days.")?.invoice).toBe(15);
  expect(edit("My client pays on time.", late)).toMatchObject({
    invoice: 5,
    early: 0n,
  });
  expect(edit("Restore the original invoice date.", late)).toMatchObject({
    invoice: 5,
    early: 0n,
  });
  expect(edit("Why is the invoice late?", late, "proof")).toEqual(late);
  expect(edit("Rent can’t move. What are my options?", late)).toEqual(late);
  expect(edit("Rent can't move. The invoice is two weeks late.")?.invoice).toBe(
    19,
  );
  expect(edit("Show a timeline", late, "price")).toEqual(late);
});

test("a locked purchase moves only after an explicit unlock", () => {
  const locked = edit(
    "Keep the March 8 purchase and show a split",
    late,
    "split",
  )!;
  expect(locked.locked).toBe(true);
  expect(edit("Delay the camera by two weeks", locked)).toBeNull();
  const later = edit(
    "Unlock the camera date and move the purchase to Mar. 22",
    locked,
  )!;
  expect(later).toMatchObject({ locked: false, purchase: 22, invoice: 19 });
  expect(edit("Restore the camera date", later)?.purchase).toBe(8);
  expect(edit("The camera cannot move.", base)?.locked).toBe(true);
});

test("sample caps, split amounts and yen prices keep their native precision", () => {
  const capped = edit(
    "The client caps the early amount at €900.",
    late,
    "split",
  )!;
  expect(capped).toMatchObject({ cap: 90000n, early: 90000n, invoice: 19 });
  expect(
    edit("The client can't pay more than €900 early.", late, "split"),
  ).toEqual(capped);
  expect(
    edit(
      "Keep March 8 and collect €1,000 by March 11",
      { ...base, invoice: 19 },
      "split",
    ),
  ).toMatchObject({ locked: true, early: 100000n, invoice: 19 });
  expect(forecast(studio, capped)).toMatchObject({ gap: 11000n });
  expect(edit("Remove the client cap.", capped, "split")).toMatchObject({
    cap: null,
    early: 90000n,
  });
  expect(edit("Try €999.99 early by March 11.", late, "split")).toMatchObject({
    early: 99999n,
    invoice: 19,
  });
  expect(
    edit("Ask the client for an advance on March 11.", late, "split"),
  ).toEqual(late);
  expect(
    edit("Buy the ¥150,000 camera on March 16 and always keep $800."),
  ).toMatchObject({ price: 150000n, purchase: 16, locked: false });
  expect(
    edit("What if the camera costs 15000 yen?", late, "price"),
  ).toMatchObject({ price: 15000n, early: 0n });
  expect(edit("Use the spending limit", late, "price")?.price).toBe(15000n);
  expect(
    edit(
      "How much could I pay for the camera on March 8 without asking the client for anything early?",
      late,
      "price",
    ),
  ).toEqual({ ...late, early: 0n });
  const household = sample("Household");
  expect(
    interpret(
      "Delay the laptop by a week.",
      layout("options"),
      original(household),
      household,
    )?.purchase,
  ).toBe(15);
});

test("ambiguous, invalid and protected changes never partially apply", () => {
  for (const q of [
    "Client pays six weeks late",
    "Client pays late on April 1",
    "Client pays Mar 32",
    "Move the invoice to March 7 or March 8",
    "Move the invoice to March 9 and move it to March 17",
    "Move rent to March 11",
    "Set the reserve to $250",
    "Pay an advance of €4,000",
    "Change the camera price to ¥10.25",
    "Spend ¥10,00",
    "Spend -¥25000",
    "Move the invoice to March 8 and try €10 early",
    "Try €250 by March 10 as an advance",
    "Move the purchase to March 15 and always keep $900",
    "The client is not late",
    "Don't delay the invoice by two weeks",
    "Don't move the invoice to March 12",
    "The invoice is due two weeks after rent",
    "Please delay the invoice by -2 days",
    "Postpone the camera until tomorrow",
  ])
    expect(edit(q, late), q).toBeNull();
  expect(late).toEqual({ ...original(studio), invoice: 19, early: 100000n });
});

const acme: Transaction = {
  id: "incoming-1",
  label: "Acme Invoice",
  date: "2028-03-05",
  status: "planned",
  kind: "invoice",
  currency: "USD",
  amount: 100000n,
  source: "Manual",
};
const salary: Transaction = {
  ...acme,
  id: "incoming-2",
  label: "Salary",
  date: "2028-03-07",
  kind: "income",
};
const music: Transaction = {
  ...acme,
  id: "sub-1",
  label: "Music",
  amount: -1500n,
  kind: "subscription",
};
const software: Transaction = {
  ...music,
  id: "sub-2",
  label: "Software renewal",
};
const personal: Ledger = {
  ...sample("Personal"),
  opening: 50000n,
  reserve: 20000n,
  transactions: [
    salary,
    acme,
    music,
    software,
    { ...acme, id: "posted", label: "Old client", status: "settled" },
    { ...acme, id: "linked", label: "Savings transfer", transferId: "linked" },
    { ...software, id: "posted-sub", label: "Video", status: "settled" },
    {
      ...software,
      id: "pending-transfer",
      label: "Pending",
      transferCandidate: true,
    },
  ],
};
const before = original(personal);
function apply(q: string, view: View = "collection", plan: Scenario = before) {
  return interpret(q, layout(view), plan, personal);
}

test("an explicit local label selects only one planned receipt, with date arithmetic relative to the source", () => {
  const old = structuredClone(personal);
  const plan = apply("What if Acme pays a week late?")!;
  expect(plan.personal).toMatchObject({
    paymentId: acme.id,
    payOn: "2028-03-12",
  });
  plan.personal!.advance = { date: "2028-03-06", amount: 2500n };
  const changed = apply("Delay my payment by two weeks.", "collection", plan)!;
  expect(changed.personal).toMatchObject({
    paymentId: acme.id,
    payOn: "2028-03-19",
    advance: undefined,
  });
  expect(
    apply("Restore the payment date.", "collection", changed)?.personal?.payOn,
  ).toBeUndefined();
  expect(
    apply("My salary arrives on March 18th.", "collection", changed)?.personal,
  ).toMatchObject({ paymentId: salary.id, payOn: "2028-03-18" });
  expect(apply("Move Acme to the 20th.")?.personal?.payOn).toBe("2028-03-20");
  expect(apply("My salary comes in a week earlier.")?.personal?.payOn).toBe(
    "2028-02-29",
  );
  expect(personal).toEqual(old);
  expect(before.personal).toEqual({});
  const duplicates = {
    ...personal,
    transactions: [acme, { ...acme, id: "second-acme" }],
  };
  expect(
    interpret(
      "Acme pays a week late",
      layout("collection"),
      before,
      duplicates,
    ),
  ).toBeNull();
  for (const q of [
    "Delay Unknown by a week",
    "Delay the payment 5 days",
    "Old client pays ten days late",
    "Delay the Savings transfer 3 days",
    "Delay Acme or Salary two days",
  ])
    expect(apply(q), q).toBeNull();
});

test("combined edits bind explicit dates independently and refuse ambiguous calendar years", () => {
  const code = program(["verdict", "budget", "collection", "chart"]);
  const next = interpret(
    "Spend $100 on March tenth if Acme pays on March 21, 2028.",
    code,
    before,
    personal,
  );
  expect(next).toMatchObject({
    price: 10000n,
    personal: {
      spendOn: "2028-03-10",
      payOn: "2028-03-21",
      paymentId: acme.id,
    },
  });
  const range = {
    ...personal,
    transactions: [acme, { ...salary, date: "2027-12-15" }],
  };
  expect(
    interpret("Can I spend $100 on March 10?", code, before, range),
  ).toBeNull();
  expect(
    interpret("Can I spend $100 on March 10, 2028?", code, before, range)
      ?.personal?.spendOn,
  ).toBe("2028-03-10");
  expect(
    interpret(
      "How much can I spend if Acme pays on 2028-02-29?",
      code,
      before,
      personal,
    )?.personal,
  ).toEqual({ paymentId: acme.id, payOn: "2028-02-29", advance: undefined });
});

test("account-currency purchases and limits only use explicit quantities or the local solver", () => {
  expect(apply("Spend 125.25 on 2028-02-29", "budget")).toMatchObject({
    price: 12525n,
    personal: { spendOn: "2028-02-29" },
  });
  expect(
    apply("Can I afford $1,234.50 on April 9, 2028?", "budget")?.price,
  ).toBe(123450n);
  expect(apply("Apply the spending limit", "budget")?.price).toBe(
    maximumPrice(personal, before),
  );
  expect(apply("What can I spend before payday?", "budget")).toEqual(before);
  for (const q of [
    "Spend €15.25",
    "Spend $15.009",
    "Spend $10 or $25",
    "Spend $10 on February 30, 2028",
    "Spend $50 on 03/04/2028",
    "Spend -$5",
    "Spend $10k",
    "Spend $1 million",
    "Spend €$50",
    "Spend 50 bitcoin",
    "Change my reserve to $50",
  ])
    expect(apply(q, "budget"), q).toBeNull();
  const rupees = { ...personal, accountCurrency: "INR" };
  expect(
    interpret("Can I spend ₹1,500?", layout("budget"), before, rupees)?.price,
  ).toBe(150000n);
});

test("skip and restore are reversible scenario edits limited to planned subscriptions", () => {
  const skip = apply("What if I skip the Software renewal?", "subscriptions")!;
  expect(skip.personal?.skipped).toEqual([software.id]);
  const all = apply("Skip all subscriptions", "subscriptions", skip)!;
  expect(all.personal?.skipped?.sort()).toEqual([music.id, software.id]);
  expect(
    apply("Reinstate Music", "subscriptions", all)?.personal?.skipped,
  ).toEqual([software.id]);
  expect(
    apply("Restore all subscriptions", "subscriptions", all)?.personal?.skipped,
  ).toEqual([]);
  expect(apply("Skip the Video subscription", "subscriptions")).toBeNull();
  expect(apply("Skip Unknown", "subscriptions")).toBeNull();
  const duplicates = {
    ...personal,
    transactions: [music, { ...music, id: "second-music" }],
  };
  expect(
    interpret("Skip Music", layout("subscriptions"), before, duplicates),
  ).toBeNull();
  expect(apply("Don't skip Music", "subscriptions")).toBeNull();
  expect(
    apply("Skip all subscriptions except Music", "subscriptions"),
  ).toBeNull();
  expect(apply("Skip Music and Software renewal", "subscriptions")).toBeNull();
  expect(
    apply(
      "Show recurring charges and let me try skipping a renewal",
      "subscriptions",
    ),
  ).toEqual(before);
  expect(before.personal).toEqual({});
});

test("planner selection preserves local assumptions and never infers an amount", () => {
  const leave = { start: "2028-03-01", end: "2028-03-31" };
  const plan = { ...before, personal: { planning: { leave } } };
  for (const [q, focus] of [
    ["What if the euro weakens?", "fx"],
    ["Can I take a month off?", "leave"],
    ["Could we hire in June?", "hiring"],
    ["Plan a $1000 savings goal", "savings"],
    ["How do I pay off a $5000 loan?", "debt"],
  ])
    expect(apply(q, "planner", plan)).toEqual({
      ...plan,
      personal: { planning: { leave, focus } },
    });
});

test("complete planning requests use exact account units, dates, rates and terms", () => {
  const from = "from March 1, 2028 through March 31, 2028";
  const dates = { start: "2028-03-01", end: "2028-03-31" };
  const plan = (q: string) => apply(q, "planner")?.personal?.planning;
  expect(plan("Take unpaid leave " + from)).toMatchObject({
    focus: "leave",
    leave: dates,
  });
  expect(plan("Save $125.25 " + from)).toMatchObject({
    savings: { ...dates, amount: 12525n },
  });
  expect(plan("Hire at $1,000 weekly " + from)).toMatchObject({
    hiring: { ...dates, amount: 100000n, frequency: "weekly" },
  });
  const debt =
    "Repay a $1,234.56 loan at 6.25% APR over 12 months starting 2028-03-05";
  expect(plan(debt)).toMatchObject({
    debt: { amount: 123456n, bps: 625, months: 12, start: "2028-03-05" },
  });
  const ledger = {
    ...personal,
    transactions: [{ ...acme, currency: "EUR", rate: "1.1" }],
  };
  expect(
    interpret(
      "What if the euro weakens by 7.25% " + from,
      layout("planner"),
      before,
      ledger,
    )?.personal?.planning,
  ).toMatchObject({ fx: { ...dates, currency: "EUR", bps: -725 } });
  expect(apply("Save €100 " + from, "planner")).toBeNull();
  expect(apply(debt.replace("12 months", "601 months"), "planner")).toBeNull();
  expect(apply("Unpaid leave from March 31 to March 11", "planner")).toBeNull();
  expect(plan("Save $100 monthly " + from)).toEqual({ focus: "savings" });
  const locked = {
    ...before,
    personal: {
      planning: {
        hiring: {
          start: "2028-03-04",
          end: "2028-04-04",
          amount: 500n,
          locked: true,
          frequency: "weekly" as const,
        },
      },
    },
  };
  expect(apply("Hire at $1,000 weekly " + from, "planner", locked)).toBeNull();
});
