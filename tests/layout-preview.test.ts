import { expect, test } from "vitest";
import { layout, program, validate } from "../src/lib/layout-language";
import { previewLayout } from "../src/lib/layout-preview";

test("the first complete verdict previews before the options or chart", () => {
  const [root, verdict, options, chart] = layout("options").split("\n");
  expect(previewLayout(root)).toBeNull();
  expect(previewLayout(root + "\n" + verdict.slice(0, -1))).toBeNull();
  const first = root + "\n" + verdict;
  const firstView = program(["verdict"]);
  expect(previewLayout(first)).toBe(firstView);
  expect(validate(first)).toBeNull();
  for (let i = 0; i < options.length; i++) {
    expect(previewLayout(first + "\n" + options.slice(0, i))).toBe(firstView);
  }
  const second = first + "\n" + options;
  expect(previewLayout(second)).toEqual(program(["verdict", "options"]));
  expect(previewLayout(second + "\n" + chart)).toBe(layout("options"));
});

test("an edit reuses only reachable definitions, in the new order", () => {
  const previous = layout("options");
  const root = "root = Decision([verdict, split, draft, chart])";
  expect(previewLayout(root.slice(0, -1), previous)).toBeNull();
  expect(previewLayout("options=null", previous)).toBeNull();
  expect(previewLayout(root, previous)).toBe(layout("purchase"));
  const start = root + '\noptions = null\nsplit = SplitEditor("invoice")';
  const partial = start + '\ndraft = DraftCard("invoice"';
  expect(previewLayout(partial, previous)).toBe(
    program(["verdict", "split", "chart"]),
  );
  expect(validate(partial, previous)).toBeNull();
  const complete = partial + ")";
  expect(previewLayout(complete, previous)).toBe(layout("split"));
  expect(validate(complete, previous)).toBe(layout("split"));
  expect(previewLayout(complete)).toBeNull();
});

test("an edit can arrive one character at a time without losing a resolved block", () => {
  const previous = layout("options");
  const root = "root = Decision([verdict, split, draft, chart])";
  const patch =
    root +
    '\r\noptions=null\r\nsplit=SplitEditor("invoice")\r\ndraft=DraftCard("invoice")';
  for (let i = root.length; i <= patch.length; i++) {
    const prefix = patch.slice(0, i);
    expect(previewLayout(prefix, previous)).toBe(
      i === patch.length
        ? layout("split")
        : prefix.includes('SplitEditor("invoice")')
          ? program(["verdict", "split", "chart"])
          : layout("purchase"),
    );
  }
});

test("the draft waits for its split, including in fenced CRLF output", () => {
  const [root, verdict, split, draft, chart] = layout("split").split("\n");
  const start = ["```layout", root, "", verdict, draft].join("\r\n");
  expect(previewLayout(start)).toBe(program(["verdict"]));
  const middle = start + "\r\n" + split;
  expect(previewLayout(middle)).toBe(program(["verdict", "split", "draft"]));
  expect(previewLayout(middle + "\r\n" + chart + "\r\n```")).toBe(
    layout("split"),
  );
});

test("unsafe completed statements never become visible or committable", () => {
  const previous = layout("options");
  const root = "root = Decision([verdict, price, chart])";
  for (const unsafe of [
    "price = null",
    'price = PriceControl("invented")',
    "price = PriceControl(15000)",
    'price = PriceControl("purchase", 123)',
    'price = SendMoney("purchase")',
    'price = PriceControl("purchase")\nunknown = null',
    'price = PriceControl("purchase")\noptions = OptionsCompare("rent")',
    'price = PriceControl("purchase")\nprice = PriceControl("purchase")',
    'price = PriceControl("purchase")\nroot = Decision([verdict, chart])',
  ]) {
    const code = root + "\n" + unsafe;
    expect(previewLayout(code, previous)).toBeNull();
    expect(validate(code, previous)).toBeNull();
  }
  for (const refs of [
    "unknown",
    "constructor",
    "chart",
    "draft",
    "options, price",
  ]) {
    expect(
      previewLayout(
        "root = Decision([verdict, " + refs + ", chart])",
        previous,
      ),
    ).toBeNull();
  }
  expect(previewLayout(root, previous + "\nunknown = 100")).toBeNull();
  expect(previewLayout(root + "\n" + " ".repeat(1800), previous)).toBeNull();
});
