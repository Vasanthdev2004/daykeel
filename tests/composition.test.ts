import { describe, expect, test } from "vitest";
import {
  allowedFor,
  inspectLayout,
  validate,
  layout,
  prompt,
} from "../src/lib/layout-language";
import { previewLayout } from "../src/lib/layout-preview";
import {
  ask,
  initial,
  parseStore,
  serializeStore,
  updateLedger,
  displayCode,
} from "../src/lib/tools";
import { templateText, parseTemplate } from "../src/lib/history";
const board = `root = Decision([verdict, board])
verdict = VerdictBanner("purchase")
board = Dashboard([filters, highlights, pair, edit])
filters = FilterBar(["period", "status"])
highlights = Row([low, end])
low = Metric("lowest")
end = Metric("closing")
pair = Grid([left, right])
left = Card("spending", [parts])
parts = Chart("categories", "donut")
right = Chart("balances", "area")
edit = Form(["price", "invoiceDate", "advance"])`;
describe("dashboard composition", () => {
  test("binds a full program, replaces a nested chart, and removes unreachable definitions", () => {
    expect(validate(board)).toBe(board);
    expect(inspectLayout(board)?.widgets.size).toBe(10);
    expect(validate('parts = Chart("categories", "pie")', board)).toBe(
      board.replace("donut", "pie"),
    );
    const one = validate("pair = Grid([right])", board);
    expect(one).not.toContain("left =");
    expect(one).not.toContain("donut");
    expect(validate(one!)).toBe(one);
    expect(validate(layout("options"), board)).toBe(layout("options"));
    expect(validate(board, layout("options"))).toBe(board);
    expect(allowedFor(board, false)).toBe(true);
    expect(allowedFor(board, true)).toBe(false);
    expect(allowedFor(board.replace("invoiceDate", "payDate"), false)).toBe(
      false,
    );
    expect(prompt(board, false)).toContain('Chart("dataset", "kind")');
    expect(prompt(board, false, true)).toContain("Always return a dashboard");
    expect(allowedFor(board.replace("Form([", "Form ( [ "), true)).toBe(false);
  });
  test("preserves all previously supported layouts", () => {
    for (const view of [
      "purchase",
      "ledger",
      "spending",
      "planner",
      "accounts",
      "budget",
      "collection",
      "subscriptions",
      "options",
      "split",
      "proof",
      "price",
      "counter",
    ] as const) {
      expect(validate(layout(view))).toBe(layout(view));
    }
  });
  test("streams only complete, reachable, verified widgets", () => {
    const halfway =
      board.slice(0, board.indexOf("right =")) + 'right = Chart("balanc';
    const partial = previewLayout(halfway);
    expect(partial).toContain("Grid([left])");
    expect(partial).toContain("donut");
    expect(partial).not.toContain("right");
    expect(validate(halfway)).toBeNull();
    expect(
      previewLayout('parts = Chart("categories", "bar")', board),
    ).toContain('"bar"');
    expect(previewLayout(board)).toBe(board);
  });
  test("the catalog rejects invalid strings, joins, hidden calls, cycles and actions", () => {
    for (const invalid of [
      board.replace("donut", "waterfall"),
      board.replace("balances", "secret"),
      board.replace('"closing"', "123"),
      board.replace('"closing"', '"closing",12'),
      board.replace('"closing"', "$state"),
      board.replace('Metric("closing")', 'Query("payments")'),
      board.replace('Metric("closing")', 'Metric("closing")()'),
      board.replace('Metric("closing")', 'Metric("closing") // ok'),
      board.replace("left, right", "pair, right"),
      board.replace("left, right", "right, right"),
      board.replace("Grid([left", "Grid([filters"),
      board.replace("invoiceDate", "balance"),
      board.replace('["period", "status"]', '["status", "status"]'),
      board + '\nextra = Metric("net")',
      board + '\nextra = Delete("ledger")',
      board.replace("left, right", "missing, right"),
      board.replace("board = Dashboard", "board = Row"),
    ])
      expect(validate(invalid), invalid).toBeNull();
    expect(validate('fake = Metric("net")', board)).toBeNull();
    expect(validate("right = null", board)).toBeNull();
    expect(validate('right = Chart("categories", "line")', board)).toBeNull();
  });
  test("a layout request alone cannot mutate a scenario and saved dashboards survive reload", () => {
    const book = initial(),
      w = book.Studio,
      t = w.tools[0];
    const next = ask(
      t,
      "Show a dashboard with a form for invoice date and advance",
      board,
      w.ledger,
    )!;
    expect(next?.plan).toEqual(t.plan);
    w.tools[0] = { ...next, pinned: true };
    const changed = updateLedger(w, { renewal: true });
    expect(validate(displayCode(changed.tools[0], changed.ledger))).toContain(
      "Dashboard",
    );
    expect(parseStore(serializeStore(book)).Studio.tools[0].code).toBe(board);
  });
  test("portable dashboard templates are anonymous, scoped and revalidated", () => {
    const raw = templateText(board, false)!;
    expect(raw).not.toMatch(/highlights|parts|Camera purchase/);
    expect(parseTemplate(raw, true)).toBeNull();
    expect(parseTemplate(raw, false)?.code).toContain("donut");
    expect(parseTemplate(raw.replace("donut", "evil"), false)).toBeNull();
  });
});
