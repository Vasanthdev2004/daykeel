import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { solveAdvance } from "../src/lib/advance";
import { parseCsv, previewCsv, suggestMapping } from "../src/lib/csv";
import { forecast } from "../src/lib/forecast";
import { sample } from "../src/lib/ledger";
import { original } from "../src/lib/scenarios";
import {
  dayNumber,
  isoDay,
  transactionsSchema,
  type Transaction,
} from "../src/lib/transactions";

function importRows(name: string, existing: Transaction[] = []) {
  const csv = readFileSync("examples/freelancer/" + name, "utf8");
  const file = parseCsv(csv, name);
  const { error, rows } = previewCsv(
    file,
    suggestMapping(file.headers),
    existing,
  );
  expect(error).toBeNull();
  expect(rows.every((r) => !r.duplicate && !r.issue && !r.needsRate)).toBe(
    true,
  );
  return transactionsSchema.parse(
    rows.map((row) => ({ ...row.transaction, id: name + row.line })),
  );
}

test.each([
  {
    project: "01-project.csv",
    extra: "02-new-renewal.csv",
    date: "2027-04-11",
    due: "2027-04-19",
    initial: 40000n,
    revised: 65000n,
    limit: 50000n,
    gap: 15000n,
    remainder: 200000n,
  },
  {
    project: "03-project.csv",
    extra: "04-new-renewal.csv",
    date: "2027-05-09",
    due: "2027-05-17",
    initial: 27000n,
    revised: 66000n,
    limit: 45000n,
    gap: 21000n,
    remainder: 293000n,
  },
])("$project reproduces the split and the gap after $extra", (trial) => {
  const { project, extra, date, due, initial, revised, limit, gap, remainder } =
    trial;
  const rows = importRows(project);
  expect(rows).toHaveLength(4);
  expect(rows.filter((r) => r.kind === "bill").map((r) => r.label)).toEqual([
    "Equipment",
    "Lease",
  ]);
  const invoice = rows.find((r) => r.kind === "invoice")!;
  const ledger = { ...sample("Personal"), transactions: rows };
  const personal = {
    paymentId: invoice.id,
    payOn: isoDay(dayNumber(invoice.date) + 14),
  };
  const late = { ...original(ledger), personal };
  expect(forecast(ledger, late)).toMatchObject({
    breach: { label: "Lease", balance: -initial },
    final: remainder,
  });
  expect(solveAdvance(ledger, late)).toMatchObject({
    amount: initial,
    date,
    due,
  });

  const renewals = importRows(extra, rows);
  expect(renewals).toMatchObject([{ kind: "subscription", status: "planned" }]);
  const updated = { ...ledger, transactions: [...rows, ...renewals] };
  const before = structuredClone(updated.transactions);
  const lease = dayNumber(date) + 1;
  // Independently sum every non-invoice entry before the delayed receipt.
  const cash = updated.transactions
    .filter((row) => row.date < due && row.id !== invoice.id)
    .reduce((balance, row) => balance + row.amount, 0n);
  expect(cash + limit).toBe(-gap);
  expect(solveAdvance(updated, late)).toMatchObject({
    amount: revised,
    date,
    due,
    result: { breach: null, final: invoice.amount + cash },
    less: { breach: { day: lease, balance: -1n } },
  });
  expect(
    forecast(updated, {
      ...late,
      personal: { ...personal, advance: { date, amount: limit } },
    }),
  ).toMatchObject({
    breach: { day: lease, balance: -gap },
    final: invoice.amount + cash,
  });

  const skipped = {
    ...late,
    personal: { ...personal, skipped: [renewals[0].id] },
  };
  expect(solveAdvance(updated, skipped)).toMatchObject({
    amount: initial,
    remainder,
    date,
    due,
    result: { breach: null, final: remainder },
    less: { breach: { day: lease, balance: -1n } },
  });
  expect(initial + remainder).toBe(invoice.amount);
  expect(updated.transactions).toEqual(before);
});
