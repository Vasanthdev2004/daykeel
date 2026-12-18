import { expect, test } from "vitest";
import {
  accountValue,
  amountText,
  currencyCodes,
  formatAmount,
  isCurrency,
  minorDigits,
  parseAmount,
  usdValue,
} from "../src/lib/currencies";

test("settlement rounds once in the receiving currency at its own precision", () => {
  expect(accountValue(1n, "USD", "JPY", "150")).toBe(2n);
  expect(accountValue(-1n, "USD", "JPY", "150")).toBe(-2n);
  expect(accountValue(1n, "JPY", "KWD", "0.0025")).toBe(3n);
  expect(accountValue(3n, "JPY", "CLF", "1.23456")).toBe(37037n);
  expect(accountValue(1001n, "KWD", "EUR", "1.05")).toBe(105n);
  expect(accountValue(1n, "CLF", "JPY", "4")).toBe(0n);
});

test("account currency identity never requires a quote, and other pairs cannot inherit USD", () => {
  for (const code of currencyCodes) {
    expect(accountValue(-12345n, code, code)).toBe(-12345n);
    expect(accountValue(5n, code, code, "2")).toBe(5n);
  }
  expect(accountValue(100n, "USD", "EUR")).toBeNull();
  expect(accountValue(100n, "EUR", "USD", "0")).toBeNull();
  expect(accountValue(100n, "XXX", "XXX")).toBeNull();
  expect(accountValue(100n, "USD", "XXX", "1")).toBeNull();
});

test("the SIX snapshot accepts only codes with numeric minor units", () => {
  expect(currencyCodes).toHaveLength(165);
  expect(currencyCodes).toEqual([...new Set(currencyCodes)].sort());
  expect(["JPY", "INR", "KWD", "CLF"].map(minorDigits)).toEqual([0, 2, 3, 4]);
  expect(isCurrency("XCG")).toBe(true);
  for (const code of [
    "usd",
    "BGN",
    "XXX",
    "XAU",
    "XTS",
    "BTC",
    "$",
    "constructor",
  ]) {
    expect(isCurrency(code)).toBe(false);
    expect(() => minorDigits(code)).toThrow(RangeError);
    expect(parseAmount("1", code)).toBeNull();
    expect(usdValue(1n, code, "1")).toBeNull();
  }
});

test("the editor round-trips exact signed minor units at every supported scale", () => {
  for (const code of currencyCodes) {
    for (const amount of [
      -999999999999999999n,
      -1n,
      0n,
      10n,
      999999999999999999n,
    ])
      expect(parseAmount(amountText(amount, code), code)).toBe(amount);
  }
  expect(parseAmount("+42.1", "USD")).toBe(4210n);
  expect(parseAmount("-0.00", "USD")).toBe(0n);
  expect(parseAmount("-1.001", "KWD")).toBe(-1001n);
  expect(parseAmount("0.0001", "UYW")).toBe(1n);
});

test("invalid amounts, excess precision and unsafe size never silently round", () => {
  for (const text of [
    "",
    "-",
    " 2",
    "2 ",
    "1,200",
    ".50",
    "2.",
    "1e2",
    "$4",
    "(2)",
    "2.000",
    "10000000000000000",
  ])
    expect(parseAmount(text, "USD")).toBeNull();
  expect(parseAmount("1.0", "JPY")).toBeNull();
  expect(parseAmount("1.0000", "KWD")).toBeNull();
  expect(parseAmount("1.00000", "CLF")).toBeNull();
});

test("display preserves exact digits and distinguishes dollar and yen symbols", () => {
  expect(formatAmount(-100000n, "USD")).toBe("−$1,000");
  expect(formatAmount(12345n, "CAD")).toBe("CA$123.45");
  expect(formatAmount(180000n, "JPY")).toBe("¥180,000");
  expect(formatAmount(180000n, "CNY")).toBe("CN¥1,800");
  expect(formatAmount(123456789012345678n, "KWD")).toBe(
    "KWD 123,456,789,012,345.678",
  );
  expect(formatAmount(1n, "CLF")).toBe("CLF 0.0001");
});

test("USD is identity and missing or invalid manual rates block other currencies", () => {
  expect(usdValue(-1200n, "USD")).toBe(-1200n);
  expect(usdValue(1200n, "USD", "2")).toBe(1200n);
  for (const rate of [
    undefined,
    "",
    "0",
    "0.00",
    "-1",
    "1.2e3",
    "Infinity",
    "1.000000001",
  ])
    expect(usdValue(1200n, "EUR", rate)).toBeNull();
});

test("USD settlement applies the rate in native units and rounds just once", () => {
  expect(usdValue(100000n, "EUR", "1.10")).toBe(110000n);
  expect(usdValue(3n, "JPY", "0.005")).toBe(2n);
  expect(usdValue(-3n, "JPY", "0.005")).toBe(-2n);
  expect(usdValue(1001n, "KWD", "3.25")).toBe(325n);
  expect(usdValue(50n, "CLF", "1")).toBe(1n);
  expect(usdValue(49n, "CLF", "1")).toBe(0n);
  expect(usdValue(-999999999999999999n, "INR", "0.01")).toBe(
    -10000000000000000n,
  );
});
