import { expect, test, vi } from "vitest";
import { answerCharts, nextSteps, whatIf } from "../src/lib/agent-answers";
import { previewAction } from "../src/lib/agent-actions";
import { tools, type AgentPlan } from "../src/lib/agent-protocol";
import { queryFinance } from "../src/lib/agent-queries";
import {
  loadChat,
  numericSummary,
  prepareTurn,
  rerunTools,
  runTools,
  saveChat,
  sharePreview,
  type AgentTurn,
} from "../src/lib/agent";
import { chartOptions } from "../src/lib/dashboard-catalog";
import { forecast } from "../src/lib/forecast";
import { sample, type Ledger } from "../src/lib/ledger";
import { providers } from "../src/lib/providers";
import { original } from "../src/lib/scenarios";
import { initial } from "../src/lib/tools";
import { dayNumber, type Transaction } from "../src/lib/transactions";

const today = "2027-03-01";
const book = initial();
const studio = book.Studio;
const plan = (id: string) => studio.tools.find((t) => t.id === id)!.plan;
function row(
  id: string,
  date: string,
  amount: bigint,
  patch: Partial<Transaction> = {},
): Transaction {
  return {
    id,
    date,
    amount,
    currency: "USD",
    label: "Lease",
    kind: "bill",
    status: "planned",
    source: "Statement row " + id,
    ...patch,
  };
}
function personal(...transactions: Transaction[]): Ledger {
  return {
    ...sample("Personal"),
    opening: 100000n,
    reserve: 50000n,
    transactions,
  };
}

test("every local tool gets a valid default chart and the model's choice comes first", () => {
  const ledger = studio.ledger;
  for (const tool of tools) {
    const [chart] = answerCharts({ tools: [tool] }, ledger);
    expect(chartOptions[chart.dataset]).toContain(chart.kind);
  }
  expect(answerCharts({ tools: ["spending", "cashflow"] }, ledger)).toEqual([
    { dataset: "categories", kind: "donut" },
    { dataset: "balances", kind: "area" },
  ]);
  expect(answerCharts({ tools: ["cashflow"] }, ledger)).toEqual([
    { dataset: "balances", kind: "area" },
  ]);
  expect(
    answerCharts(
      {
        tools: ["cashflow", "overview", "income"],
        chart: { dataset: "balances", kind: "line" },
      },
      ledger,
    ),
  ).toEqual([
    { dataset: "balances", kind: "line" },
    { dataset: "cashflow", kind: "bar" },
  ]);
  expect(answerCharts({ tools: [] }, ledger)).toEqual([]);
  // An empty or single-item chart gives way to the next one, and the
  // balance line stands in when none is left.
  const counts = { renewals: 0, accounts: 1, categories: 3, balances: 9 };
  const rows = (dataset: string) => counts[dataset as keyof typeof counts] ?? 0;
  expect(answerCharts({ tools: ["subscriptions"] }, ledger, rows)).toEqual([
    { dataset: "balances", kind: "area" },
  ]);
  expect(answerCharts({ tools: ["accounts"] }, ledger, rows)).toEqual([
    { dataset: "balances", kind: "area" },
  ]);
  expect(
    answerCharts({ tools: ["subscriptions", "spending"] }, ledger, rows),
  ).toEqual([{ dataset: "categories", kind: "donut" }]);
  expect(answerCharts({ tools: ["audit"] }, ledger, () => 1)).toEqual([
    { dataset: "transactions", kind: "table" },
  ]);
  expect(answerCharts({ tools: ["cashflow"] }, ledger, () => 0)).toEqual([]);
  // Uncategorized Personal spending splits by merchant instead.
  expect(answerCharts({ tools: ["spending"] }, personal())).toEqual([
    { dataset: "merchants", kind: "donut" },
  ]);
  expect(
    answerCharts(
      { tools: ["spending"] },
      {
        ...personal(),
        categoryRules: [{ merchant: "Lease", category: "Housing" }],
      },
    ),
  ).toEqual([{ dataset: "categories", kind: "donut" }]);
});

test("rows that name a day or a recorded transaction carry a local target", () => {
  const late = plan("timing");
  const cash = queryFinance(studio.ledger, late, "cashflow");
  expect(cash.facts.find((f) => f.label === "Lowest balance")).toMatchObject({
    detail: "2027-03-12 · Rent",
    target: { kind: "day", day: 12 },
  });
  expect(cash.facts.find((f) => f.label === "Reserve")?.target).toBeUndefined();
  const l = personal(
    row("lease", "2027-04-12", -170000n),
    row("pay", "2027-04-05", 240000n, {
      label: "Client invoice",
      kind: "invoice",
    }),
  );
  const spending = queryFinance(l, original(l), "spending");
  expect(spending.facts[0]).toMatchObject({
    label: "Lease",
    target: { kind: "transaction", id: "lease" },
  });
  const book = initial();
  book.current = "Personal";
  book.Personal.ledger = l;
  const [found] = runTools(book, original(l), { tools: [], search: "lease" });
  expect(found.facts[0].target).toEqual({ kind: "transaction", id: "lease" });
  // A proposed purchase has no record, so it opens its day instead.
  const buying = {
    ...original(l),
    price: 1000n,
    personal: { spendOn: "2027-04-07" },
  };
  const outflows = queryFinance(l, buying, "spending");
  expect(
    outflows.facts.find((f) => f.label === "Proposed purchase")?.target,
  ).toMatchObject({ kind: "day" });
});

test("targets stay on the device and saved answers with targets load again", () => {
  const late = plan("timing");
  const results = [queryFinance(studio.ledger, late, "cashflow")];
  for (const text of [
    sharePreview(results, true),
    sharePreview(results, false),
    numericSummary(results),
  ])
    expect(text).not.toMatch(/target|"kind"|"day"/);
  const data = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => data.get(k),
    setItem: (k: string, v: string) => data.set(k, v),
  });
  const turn: AgentTurn = {
    id: "1",
    question: "When do I run lowest?",
    text: "Check the low point first.",
    plan: { tools: ["cashflow"] },
    results,
    revision: 0,
    day: today,
    note: "Rejected. No change made.",
    outcome: "rejected",
  };
  saveChat("s", [turn]);
  expect(loadChat("s")[0].results[0].facts).toEqual(results[0].facts);
  vi.unstubAllGlobals();
  // A local next-step receipt is never part of the model's history.
  const model = {
    provider: "codex",
    model: providers.codex.models[0],
  } as const;
  const input = prepareTurn(model, false, "And then?", [turn]);
  expect(input.history[0].outcome).toBeUndefined();
  expect(JSON.stringify(input)).not.toMatch(/Rejected|target|2027-03-12/);
  const proposed = prepareTurn(model, false, "And then?", [
    { ...turn, plan: { tools: [], action: { type: "reserve", amount: "1" } } },
  ]);
  expect(proposed.history[0].outcome).toBe("rejected");
});

test("next steps follow the answer and pass the same checks as a model proposal", () => {
  const ledger = studio.ledger;
  // The reserve holds: a question about incoming money gets a stress test
  // that names the payment and only previews it.
  const holding = nextSteps(ledger, plan("purchase"), ["income"], today);
  expect(holding).toEqual([
    expect.objectContaining({
      id: "late-payment",
      label: "If Client invoice lands Mar 19",
      test: true,
      action: { type: "delay", date: "2027-03-19" },
    }),
  ]);
  // Spending, subscription and cash flow questions get no stress test.
  for (const asked of [
    ["spending", "cashflow"],
    ["subscriptions", "overview"],
    ["cashflow"],
  ] as const)
    expect(nextSteps(ledger, plan("purchase"), asked, today)).toEqual([]);
  // Below reserve: the earliest later purchase date that keeps it.
  const late = plan("timing");
  expect(forecast(ledger, late)).toMatchObject({ breach: { day: 12 } });
  const [later] = nextSteps(ledger, late, ["cashflow", "spending"], today);
  expect(later).toMatchObject({
    id: "later-purchase",
    label: "Buy on Mar 20 instead",
    action: { type: "purchase", amount: "180000", date: "2027-03-20" },
  });
  const preview = previewAction(
    ledger,
    late,
    later.action,
    later.question,
    today,
  );
  expect("error" in preview).toBe(false);
  if (!("error" in preview)) {
    expect(preview.planPatch).toEqual({ price: 180000n, purchase: 20 });
    expect(preview.forecast.blocked || preview.forecast.breach).toBeFalsy();
  }
  // A positive low can be covered by a lower reserve instead.
  const household = book.Household;
  const timing = household.tools.find((t) => t.id === "timing")!.plan;
  const steps = nextSteps(household.ledger, timing, ["overview"], today);
  expect(steps.map((s) => s.id)).toEqual(["later-purchase", "lower-reserve"]);
  expect(steps[1]).toMatchObject({
    label: "Lower reserve to $300",
    action: { type: "reserve", amount: "300" },
  });
  // A locked purchase date can't move, and unrelated tools offer nothing.
  expect(
    nextSteps(ledger, { ...late, locked: true }, ["cashflow"], today).map(
      (s) => s.id,
    ),
  ).not.toContain("later-purchase");
  expect(nextSteps(ledger, late, ["audit"], today)).toEqual([]);
  expect(nextSteps(ledger, late, [], today)).toEqual([]);
});

test("Personal next steps skip one named renewal or delay one named payment", () => {
  const l = personal(
    row("music", "2027-04-15", -1500n, {
      label: "Music",
      kind: "subscription",
    }),
    row("pay", "2027-04-05", 240000n, {
      label: "Client invoice",
      kind: "invoice",
    }),
    row("lease", "2027-04-12", -170000n),
  );
  const p = original(l);
  const steps = nextSteps(l, p, ["subscriptions", "income"], today);
  expect(steps).toMatchObject([
    {
      id: "skip-renewal",
      label: "Skip Music renewal · Apr 15",
      action: { type: "skip", label: "Music" },
    },
    {
      id: "late-payment",
      label: "If Client invoice lands Apr 19",
      test: true,
      action: { type: "delay", label: "Client invoice", date: "2027-04-19" },
    },
  ]);
  expect(steps[0].test).toBeUndefined();
  // A payee already named as a renewal or subscription isn't named twice.
  for (const label of ["Software renewal", "Video Subscription"]) {
    const named = personal(
      row("sw", "2027-04-09", -2900n, { label, kind: "subscription" }),
    );
    expect(
      nextSteps(named, original(named), ["subscriptions"], today)[0]?.label,
    ).toBe("Skip " + label + " · Apr 9");
  }
  for (const step of steps) {
    const preview = previewAction(l, p, step.action, step.question, today);
    expect(preview).not.toHaveProperty("error");
  }
  // An already skipped renewal is not offered again.
  const skipped = { ...p, personal: { skipped: ["music"] } };
  expect(
    nextSteps(l, skipped, ["subscriptions"], today).map((s) => s.id),
  ).toEqual([]);
});

test("an opening low opens the first day, even when other rows post on it", () => {
  const cash = queryFinance(studio.ledger, plan("purchase"), "cashflow");
  expect(cash.facts.find((f) => f.label === "Lowest balance")).toMatchObject({
    detail: "2027-03-01 · Opening balance",
    target: { kind: "day", day: 1 },
  });
  const l = personal(
    row("deposit", "2027-04-01", 215000n, {
      kind: "income",
      status: "settled",
    }),
    row("lease", "2027-04-12", -170000n),
  );
  const low = queryFinance(l, original(l), "cashflow").facts.find(
    (f) => f.label === "Lowest balance",
  );
  expect(low?.detail).toBe("2027-04-01 · Opening balance");
  expect(low?.target).toEqual({ kind: "day", day: dayNumber("2027-04-01") });
});

test("budget and account rows that name a day open it", () => {
  const budget = queryFinance(studio.ledger, plan("purchase"), "budget");
  expect(budget.facts.map((f) => [f.label, f.target])).toEqual([
    ["Low at the limit", { kind: "day", day: 12 }],
    ["At ¥510,001", { kind: "day", day: 12 }],
    ["Reserve", undefined],
  ]);
  const impossible = queryFinance(
    { ...studio.ledger, reserve: 900000n },
    plan("purchase"),
    "budget",
  );
  expect(
    impossible.facts.find((f) => f.label === "Shortfall without purchase")
      ?.target,
  ).toMatchObject({ kind: "day" });
  const [current] = queryFinance(
    studio.ledger,
    plan("timing"),
    "accounts",
  ).facts;
  expect(current).toEqual({
    label: "Studio",
    value: "$3,000",
    detail: "USD · Current plan · Low −$300 on 2027-03-12 · Below reserve",
    target: { kind: "day", day: 12 },
  });
});

test("a saved answer is stale once its local reads change, and a widened one stays widened", () => {
  const late = plan("timing");
  const request: AgentPlan = { tools: ["cashflow"] };
  const turn: AgentTurn = {
    id: "1",
    question: "When do I run lowest?",
    text: "Check the low point first.",
    plan: request,
    results: runTools(book, late, request),
    revision: 0,
    day: today,
  };
  const same = (item: AgentTurn, p: typeof late) =>
    JSON.stringify(rerunTools(book, p, item)) === JSON.stringify(item.results);
  expect(same(turn, late)).toBe(true);
  expect(same(turn, { ...late, purchase: 20 })).toBe(false);
  // A month the model picked, widened to the full plan.
  const month: AgentPlan = { tools: ["cashflow"], month: "2027-02" };
  const wide: AgentTurn = {
    ...turn,
    plan: month,
    results: runTools(book, late, { tools: ["cashflow"] }),
    wide: true,
  };
  expect(same(wide, late)).toBe(true);
  expect(same({ ...wide, wide: undefined }, late)).toBe(false);
});

test("what-if dials cover every purchase day, a range of amounts and later payment days", () => {
  const ledger = studio.ledger;
  const late = plan("timing");
  const dials = whatIf(ledger, late, ["cashflow"], today);
  expect(dials.map((d) => d.id)).toEqual(["purchase-day", "purchase-amount"]);
  const [days, amounts] = dials;
  // Every day of the sample month, with the plan's own day marked.
  expect(days.points.map((p) => p.label)).toEqual(
    Array.from({ length: 31 }, (_, i) => "Mar " + (i + 1)),
  );
  expect(days.points[days.current].label).toBe("Mar " + late.purchase);
  expect(days.points[days.current].safe).toBe(false);
  // The first later day that keeps the reserve is the next step's day.
  const first = days.points.find((p, i) => i > days.current && p.safe)!;
  expect(first).toMatchObject({
    label: "Mar 20",
    safe: true,
    gap: 0n,
    step: {
      id: "try-day",
      label: "Buy on Mar 20",
      action: { type: "purchase", amount: "180000", date: "2027-03-20" },
    },
  });
  const [later] = nextSteps(ledger, late, ["cashflow"], today);
  expect(first.step.action).toEqual(later.action);
  // A position is the forecast of its own proposal, so the dial and the
  // approval card can never disagree.
  for (const dial of dials)
    for (const p of dial.points) {
      const preview = previewAction(
        ledger,
        late,
        p.step.action,
        p.step.question,
        today,
      );
      expect("error" in preview).toBe(false);
      if ("error" in preview || preview.forecast.blocked) continue;
      expect(p.low).toBe(preview.forecast.lowest.balance);
      expect(p.final).toBe(preview.forecast.final);
      expect(p.safe).toBe(!preview.forecast.breach);
      expect(p.series).toHaveLength(preview.forecast.series.length);
    }
  // Amounts run from one step to twice the price and include the price.
  expect(amounts.points[amounts.current]).toMatchObject({
    label: "¥180,000",
    step: { action: { amount: "180000", date: "2027-03-08" } },
  });
  expect(amounts.points[0].label).toBe("¥10,000");
  expect(amounts.points.at(-1)!.label).toBe("¥360,000");
  // A cheaper purchase never lowers the closing balance.
  for (let i = 1; i < amounts.points.length; i++)
    expect(amounts.points[i].final <= amounts.points[i - 1].final).toBe(true);
  // A locked purchase date keeps its day: only the amount can move.
  expect(
    whatIf(ledger, { ...late, locked: true }, ["cashflow"], today).map(
      (d) => d.id,
    ),
  ).toEqual(["purchase-amount"]);
  // A question about incoming money gets the payment day as a stress test.
  const [paid] = whatIf(ledger, plan("purchase"), ["income"], today);
  expect(paid).toMatchObject({ id: "payment-day", current: -1 });
  expect(paid.points[0].label).toBe("Mar 6");
  expect(paid.points.every((p) => p.step.test)).toBe(true);
  expect(paid.points.some((p) => !p.safe)).toBe(true);
  // Below reserve there is no stress test, and unrelated tools get no dial.
  expect(whatIf(ledger, late, ["income"], today)).toEqual([]);
  expect(whatIf(ledger, late, ["audit"], today)).toEqual([]);
  expect(whatIf(ledger, late, [], today)).toEqual([]);
});
