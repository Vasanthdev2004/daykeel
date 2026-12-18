import { expect, test } from "vitest";
import { flowParts } from "../src/components/animated-amount";
import { formatAmount } from "../src/lib/currencies";

test("amount transitions preserve every displayed currency symbol, sign and decimal", () => {
  for (const text of [
    "€0",
    "−$300",
    "+$3,300",
    "$799.99",
    "₹14,999.90",
    "¥163,501",
    "−KWD 0.001",
    "CLF 0.0001",
    formatAmount(3010n, "CAD"),
    formatAmount(-123000n, "CNY"),
  ]) {
    const { prefix, value, format } = flowParts(text)!;
    expect(typeof value).toBe("string");
    expect(prefix + new Intl.NumberFormat("en-US", format).format(value)).toBe(
      text,
    );
  }
});

test("long and non-monetary labels keep their existing text and line wrapping", () => {
  for (const text of [
    formatAmount(9007199254740993n, "USD"),
    "−",
    "$10 short",
    "4.5%",
    "€00.13",
  ])
    expect(flowParts(text)).toBeUndefined();
});
