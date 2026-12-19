import { expect, test } from "vitest";
import { validate } from "../src/lib/layout-language";
import { todayProgram } from "../src/lib/today";

// The Today board must pass the same allowlist as a model's layout. Placed
// as the board of a decision (the validator wants the verdict first), it is
// checked for catalog keys, nesting and size.
const valid = (program: string) =>
  validate(
    program.replace(
      /^root = Dashboard\(/,
      'root = Decision([verdict, board])\nverdict = VerdictBanner("purchase")\nboard = Dashboard(',
    ),
  ) !== null;
const rows = (counts: Record<string, number>) => (d: string) => counts[d] ?? 0;

test("the Today board is a valid OpenUI program that only draws what the ledger can fill", () => {
  // A plan that holds shows the reserve; one that runs short, the shortfall.
  const holds = todayProgram(rows({ renewals: 3, categories: 2 }), false, false);
  expect(holds).toContain('g = Metric("reserve")');
  expect(holds).toContain('h = Chart("renewals", "bar")');
  expect(holds).toContain('i = Chart("categories", "donut")');
  expect(valid(holds)).toBe(true);
  const short = todayProgram(rows({ renewals: 1 }), true, false);
  expect(short).toContain('g = Metric("gap")');
  expect(short).not.toContain('Chart("renewals"');
  expect(short.split("\n")[0]).toBe("root = Dashboard([a, b])");
  expect(valid(short)).toBe(true);
  // One extra chart sits on its own. Personal without category rules splits
  // spending by merchant.
  const one = todayProgram(rows({ merchants: 4 }), false, true);
  expect(one).toContain('c = Chart("merchants", "donut")');
  expect(one).not.toContain("Grid(");
  expect(valid(one)).toBe(true);
});
