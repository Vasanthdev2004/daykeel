import { expect, test } from "vitest";
import { receiptDetails } from "../src/lib/receipt-scan";

test("a receipt favors the final total over prices, taxes, tender and change", () => {
  const receipt = receiptDetails(
    "Northlight Photo\nLens $229.95\nSubtotal $229.95\nTax $20.00\nTOTAL $249.95\nCash $300.00\nChange $50.05",
    "USD",
  );
  expect(receipt.name).toBe("Northlight Photo");
  expect(receipt.price).toEqual({ currency: "USD", amount: 24995n });
});

test.each([
  ["€1.299,95", "EUR", 129995n],
  ["9 999,50 EUR", "EUR", 999950n],
  ["Rs. 1,23,456.78", "INR", 12345678n],
  ["INR 32,499", "INR", 3249900n],
  ["£25", "GBP", 2500n],
  ["¥79,000", "JPY", 79000n],
  ["KWD 4.219", "KWD", 4219n],
  ["USD 9999999999999999.99", "USD", 999999999999999999n],
])("parses price %s in native minor units", (price, currency, amount) => {
  expect(receiptDetails("Grand total\n" + price, "USD").price).toEqual({
    currency,
    amount,
  });
});

test("screenshots distinguish a current price from a list price and model number", () => {
  expect(
    receiptDetails("Trail shoes\nSKU 100012\nWas $149\nNow $99", "USD"),
  ).toMatchObject({
    name: "Trail shoes",
    price: { currency: "USD", amount: 9900n },
  });
  expect(receiptDetails("Stereo headphones $65.95", "CAD")).toMatchObject({
    name: "Stereo headphones",
    price: { currency: "CAD", amount: 6595n },
  });
});

test("multiple plausible prices require a choice, duplicates do not", () => {
  const receipt = receiptDetails("Small $5\nMedium $7\nLarge $9\n$7", "USD");
  expect(receipt.price).toBeUndefined();
  expect(receipt.candidates.map((v) => v.amount)).toEqual([500n, 700n, 900n]);
  expect(receiptDetails("Total £25\nAmount paid £25", "USD").price).toEqual({
    currency: "GBP",
    amount: 2500n,
  });
});

test("invalid totals and non-prices leave the price blank", () => {
  for (const total of [
    "-12.00",
    "−$1.99",
    "-EUR 9.00",
    "$12.OO",
    "0.00",
    "$12,34,55",
    "$10000000000000000.00",
    "¥1.50",
    "(45.50)",
    "unreadable",
  ]) {
    expect(
      receiptDetails("Lens $22\nTotal " + total, "USD").price,
      total,
    ).toBeUndefined();
  }
  expect(
    receiptDetails(
      "Order 1188\n03/02/2027\nTax $2.00\nDiscount 20%\nPhone 555.0101",
      "USD",
    ).candidates,
  ).toEqual([]);
});
