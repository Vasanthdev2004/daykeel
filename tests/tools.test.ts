import { expect, test } from "vitest";
import {
  ask,
  displayCode,
  duplicate,
  initial,
  proposal,
  updateLedger,
} from "../src/lib/tools";
import { layout, validate } from "../src/lib/layout-language";
import { solve } from "../src/lib/solver";

const { Studio: w } = initial();
const first = w.tools[0],
  ledger = w.ledger;

test("generated follow-up keeps constraints and an empty response cannot replace the layout", () => {
  const late = ask(first, "What if the client pays late?", layout("options"))!;
  const split = ask(late, "Keep the camera date", layout("split"))!;
  expect(split.plan).toMatchObject({ locked: true, invoice: 19, purchase: 8 });
  expect(split.code).toContain("SplitEditor");
  expect(ask(split, "Compare options", "")).toBeNull();
  expect(first.plan.invoice).toBe(5);
});

test("a pinned copy recalculates and a renewal invalidates the old draft", () => {
  const copy = duplicate(w, w.tools[1]);
  const t = {
    ...copy.tools.at(-1)!,
    pinned: true,
    code: layout("split"),
    plan: { ...w.tools[1].plan, early: 100000n },
  };
  const old = proposal(ledger, t.plan)!;
  expect(old).toContain("€1,000 by March 11 and €2,000 on March 19");
  expect(old).not.toMatch(/balance|reserve|rent/i);
  const l = updateLedger(copy, { renewal: true }).ledger;
  expect(validate(displayCode(t, l))).toContain("ChangeNotice");
  expect(proposal(l, t.plan)).toContain(
    "€1,200 by March 11 and €1,800 on March 19",
  );
  expect(solve(l, t.plan)).toMatchObject({ early: 120000n });
  expect(w.tools.length).toBe(3);
});

test("only the registered components and bound IDs reach the surface", () => {
  const code = layout("purchase");
  expect(validate(code)).toEqual(code);
  for (const invalid of [
    code.replace("invoice", "other"),
    code.replace("CashTimeline", "Anything"),
    code.replace('"invoice"', "5000"),
    code + '\nextra = Unknown("invoice")',
    code.replace("verdict, chart", "chart, chart"),
    "root = Decision([verdict, chart])",
  ]) {
    expect(ask(first, "late invoice", invalid)).toBeNull();
  }
  const patch =
    'root = Decision([verdict, price, chart])\nprice = PriceControl("purchase")';
  expect(validate(patch, code)).toBe(layout("price"));
  expect(validate(patch + '\nhack = Tool("other")', code)).toBeNull();
});

test("the sample question protects cash without locking a purchase", () => {
  const q = "Can I buy the ¥180,000 camera on March 8 and always keep $800?";
  expect(ask(first, q, layout("purchase"))).toMatchObject({
    plan: { locked: false },
    code: layout("purchase"),
  });
  expect(
    ask(first, "The invoice arrives one week late", layout("options"))?.plan
      .invoice,
  ).toBe(12);
  expect(
    ask(first, "Client pays on March 23", layout("options"))?.plan.invoice,
  ).toBe(23);
  expect(
    ask(first, "Client pays six weeks late", layout("options")),
  ).toBeNull();
});

test("options can be removed explicitly or implicitly during a follow-up", () => {
  const split =
    'root = Decision([verdict, split, draft, chart])\n\nsplit = SplitEditor("invoice")\ndraft = DraftCard("invoice")';
  for (const code of [
    split,
    split + "\noptions = null",
    "```layout\n" + split + "\n```",
  ]) {
    expect(validate(code, layout("options"))).toBe(layout("split"));
  }
  expect(validate(split + "\nunknown = null", layout("options"))).toBeNull();
});

test("a client date and camera lock in one question apply together", () => {
  const q =
    "The client pays on March 19. Keep the camera date and show the split and draft.";
  const combined = ask(first, q, layout("split"))!;
  expect(combined.plan).toMatchObject({
    invoice: 19,
    purchase: 8,
    locked: true,
  });
  expect(solve(ledger, combined.plan)).toMatchObject({
    reason: "split",
    early: 100000n,
  });
  expect(
    ask(
      first,
      "The client pays March 23. Can we split the invoice?",
      layout("split"),
    )?.plan.invoice,
  ).toBe(23);
  expect(
    ask(
      first,
      "Keep the March 8 purchase. The invoice arrives on March 19. Show a split.",
      layout("split"),
    )?.plan.invoice,
  ).toBe(19);
  expect(
    ask(first, "Client pays March 32. Show a split.", layout("split")),
  ).toBeNull();
  const applied = { ...combined, plan: { ...combined.plan, early: 100000n } };
  expect(
    ask(applied, "Ask the client for an advance on March 11.", layout("split"))
      ?.plan,
  ).toEqual(applied.plan);
  expect(
    ask(
      applied,
      "Why this amount if the client pays on March 19?",
      layout("proof"),
    )?.plan,
  ).toEqual(applied.plan);
});
