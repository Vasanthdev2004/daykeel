import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import {
  debitAndCredit,
  parseCsv,
  previewCsv,
  suggestMapping,
} from "../src/lib/csv";
import { settledValue, transactionsSchema } from "../src/lib/transactions";

function read(data: string) {
  const file = parseCsv(data, "statement.csv");
  const mapping = suggestMapping(file.headers);
  return { file, mapping, preview: () => previewCsv(file, mapping, []) };
}

test("separate bank debits and credits require exactly one positive magnitude", () => {
  const { mapping, preview } = read(
    [
      "Date,Description,Debit,Credit,Currency,Type",
      "2027-03-10,Purchase,34.50,,USD,DR",
      "2027-03-11,Refund,0.00,23,USD,CR",
      "2027-03-12,Rent,-900,,USD,bill",
      "2027-03-13,Reversal,12,12,USD,",
      "2027-03-14,Savings,,600,USD,Transfer",
      "2027-03-15,Cash,,,USD,",
      "2027-03-16,Store,1,0,USD,CR",
      "2027-03-17,Expense,0,0,USD,",
    ].join("\n"),
  );
  expect(mapping.columns.amount).toBe(debitAndCredit);
  const { rows } = preview();
  expect(rows[0].transaction).toMatchObject({
    amount: -3450n,
    kind: "expense",
  });
  expect(rows[1].transaction).toMatchObject({ amount: 2300n, kind: "income" });
  expect(rows.slice(2).every((row) => row.issue && !row.transaction)).toBe(
    true,
  );
  mapping.columns.kind = -1;
  expect(preview().rows[4].issue).toContain("Transfer");
  mapping.columns.credit = mapping.columns.debit;
  expect(preview().error).toContain("different");
});

test("both signed and split amount columns require explicit selection", () => {
  const { mapping, preview } = read(
    "Date,Description,Amount,Money out,Money in,Currency\n2027-04-11,Cafe,-3.25,3,,USD",
  );
  expect(preview().error).toContain("Map");
  mapping.columns.amount = debitAndCredit;
  expect(preview().rows[0].transaction?.amount).toBe(-300n);
  mapping.columns.amount = 2;
  expect(preview().rows[0].transaction?.amount).toBe(-325n);
});

test("USD quotes never become non-USD assumptions, even with manual mapping", () => {
  const file = parseCsv(
    readFileSync("public/sample-transactions.csv", "utf8"),
    "sample.csv",
  );
  const mapping = suggestMapping(file.headers, "EUR");
  expect(mapping.columns.rate).toBe(-1);
  const { rows } = previewCsv(file, mapping, []);
  expect(rows[0].needsRate).toBe(true);
  expect(rows[1].needsRate).toBe(false);
  expect(rows[1].transaction?.rate).toBeUndefined();
  mapping.columns.rate = file.headers.indexOf("USD per unit");
  expect(previewCsv(file, mapping, []).error).toContain("EUR per unit");
});

test("the rate column follows the account denomination and its exact precision", () => {
  const file = parseCsv(
    "Date,Name,Amount,Currency,USD per unit,JPY per unit\n2027-03-01,Coffee,-5,EUR,1.10,146.5\n2027-03-02,Transit,-1200,JPY,0.0067,",
    "receipt.csv",
  );
  const mapping = suggestMapping(file.headers, "JPY");
  expect(mapping.columns.rate).toBe(5);
  const { rows } = previewCsv(file, mapping, []);
  expect(rows[0].transaction?.rate).toBe("146.5");
  expect(settledValue({ ...rows[0].transaction!, id: "1" }, "JPY")).toBe(-733n);
  expect(rows[1]).toMatchObject({
    transaction: { amount: -1200n },
    needsRate: false,
  });
});

test("the downloadable sample is directly importable and preserves settlement status and rates", () => {
  const csv = readFileSync("public/sample-transactions.csv", "utf8");
  const { preview, file, mapping } = read(csv);
  const { rows } = preview();
  expect(rows).toHaveLength(5);
  const ledger = transactionsSchema.parse(
    rows.map((row) => ({ ...row.transaction, id: String(row.line) })),
  );
  expect(ledger[0]).toMatchObject({
    kind: "income",
    status: "settled",
    amount: 250000n,
  });
  expect(ledger[1]).toMatchObject({
    kind: "invoice",
    currency: "EUR",
    status: "planned",
    rate: "1.10",
  });
  expect(ledger[3].kind).toEqual("subscription");
  expect(ledger.reduce((n, row) => n + settledValue(row)!, 0n)).toBe(278000n);
  const repeated = previewCsv(file, mapping, ledger);
  expect(
    repeated.rows.every((row) => row.duplicate === "Already in ledger"),
  ).toBe(true);
  expect(ledger).toHaveLength(5);
});
test("quoted CSV keeps physical line references, escaped quotes, embedded commas, CRLF and newlines", () => {
  const { preview } = read(
    '\ufeff\r\nDate,Merchant,Amount,CCY\r\n2028-02-29,"Tours, ""travel""\r\nand more",-17.052,KWD\r\n\r\n2028-03-07,Cafe,98,JPY',
  );
  const { rows } = preview();
  expect(rows[0]).toMatchObject({
    transaction: {
      label: 'Tours, "travel" and more',
      amount: -17052n,
      source: "statement.csv · line 3",
    },
    needsRate: true,
  });
  expect(rows[1]).toMatchObject({
    line: 6,
    transaction: { amount: 98n, kind: "income", status: "planned" },
  });
});
test("defaults and date order require explicit choices, including for ambiguous dollar and yen symbols", () => {
  const { mapping, preview } = read(
    "Date\tName\tAmount\n03/04/2027\tRent\t($850)\n04/04/2027\tCamera\t¥800",
  );
  expect(preview().rows[0].issue).toContain("day first");
  mapping.dateOrder = "dmy";
  expect(preview().rows[0].issue).toContain("currency");
  mapping.currency = "CAD";
  expect(preview().rows[0].transaction).toMatchObject({
    date: "2027-04-03",
    amount: -85000n,
    currency: "CAD",
  });
  expect(preview().rows[1].issue).toContain("disagree");
  mapping.dateOrder = "mdy";
  expect(preview().rows[0].transaction?.date).toBe("2027-03-04");
  mapping.currency = "JPY";
  expect(preview().rows[1].transaction?.amount).toBe(800n);
});
test("semicolon-separated exports and explicit local numeric formats preserve amounts and USD rates", () => {
  const { mapping, preview } = read(
    "sep=;\nDate;Name;Amount;Currency;USD per unit\n2027-01-03;Consulting;1.234,56;EUR;1,10\n2027-02-10;Rent;-800;USD;",
  );
  expect(preview().rows[0].issue).toContain("amount");
  mapping.numbers = "comma";
  expect(preview().rows[0]).toMatchObject({
    line: 3,
    transaction: { amount: 123456n, rate: "1.10" },
  });
  const us = read(
    'Date,Name,Amount,Currency\n2027-01-03,Consulting,"1,234.56",USD',
  );
  us.mapping.numbers = "dot";
  expect(us.preview().rows[0].transaction?.amount).toBe(123456n);
});
test("matching rows are flagged regardless of case, redundant whitespace or numeric padding", () => {
  const { preview } = read(
    "Date,Name,Amount,Currency\n2027-03-04,Acme design,30,USD\n2027-03-04,ACME   Design,+30.00,usd\n2027-03-04,Acme design,30,EUR",
  );
  const { rows } = preview();
  expect(rows.map((row) => row.duplicate)).toEqual([
    undefined,
    "Matches line 2",
    undefined,
  ]);
});
test("manual mapping rejects reused and ambiguous columns, transfer and wrong-width rows stay excluded", () => {
  const { mapping, preview } = read(
    "When,Description,Name,Amount,Currency,Kind\n2027-03-12,Deposit,Acme,100,USD,transfer\n2027-03-12,Work,Studio,200,EUR,income\n2027-03-12,Work,Studio,2,00,EUR,income",
  );
  expect(mapping.columns.label).toBe(-1);
  expect(preview().error).toContain("Map");
  mapping.columns.date = 0;
  mapping.columns.label = 3;
  expect(preview().error).toContain("different");
  mapping.columns.label = 2;
  expect(preview().rows[0].issue).toContain("Transfer");
  expect(preview().rows[1].transaction?.label).toBe("Studio");
  expect(preview().rows[2].issue).toContain("Column count");
});
test("untrusted labels stay inert and invalid dates, currencies, signs, precision and rates are excluded", () => {
  const { rows } = read(
    "Date,Name,Amount,Currency,Kind,Status,Rate\n" +
      [
        "2027-03-04,=SUM(A1),+1,USD,income,settled,1",
        "2027-02-29,Rent,-400,USD,bill,planned,",
        "2027-03-04,Consulting,800,AAA,invoice,planned,",
        "2027-03-04,Supplies,90,USD,expense,settled,",
        "2027-03-04,Camera,-123.4,JPY,expense,planned,",
        "2027-03-04,Subscription,-10,EUR,subscription,planned,0",
        "2027-03-04,Subscription,-10,EUR,subscription,planned,1.004990219",
        "2027-03-04,Subscription,-10,EUR,subscription,cancelled,1",
      ].join("\n"),
  ).preview();
  expect(rows[0].transaction?.label).toBe("=SUM(A1)");
  expect(rows.slice(1).every((row) => row.issue && !row.transaction)).toBe(
    true,
  );
});
test("invalid and oversized CSVs cannot yield partial imports", () => {
  for (const invalid of ['"abc', '"abc"xyz', 'bad"quotes']) {
    expect(() =>
      parseCsv("Date,Name,Amount\n2027-03-04," + invalid + ",1", "file.csv"),
    ).toThrow(/quotes/);
  }
  expect(() => parseCsv("abc\0def", "file.csv")).toThrow(/UTF-8/);
  expect(() => parseCsv("A,B,C\n" + "a,b,c\n".repeat(501), "file.csv")).toThrow(
    /500/,
  );
  expect(() => parseCsv("a".repeat(1024 * 1024 + 1), "file.csv")).toThrow(
    /1 MB/,
  );
});
test("bank statement fallback applies to blank status only", () => {
  const { mapping, preview } = read(
    "Date,Description,Amount,Currency,Status\n2027-02-01,Music,-12,USD,\n2027-04-01,Music,-13,USD,planned",
  );
  mapping.defaultStatus = "settled";
  expect(preview().rows.map((row) => row.transaction?.status)).toEqual([
    "settled",
    "planned",
  ]);
});
