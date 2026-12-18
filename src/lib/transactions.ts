import { z } from "zod";
import { isCurrency, accountValue } from "./currencies";
import { decimal } from "./money";

export const dateSchema = z.string().refine((value) => {
  if (!/^(19|20|21)\d\d-\d\d-\d\d$/.test(value)) return false;
  const date = new Date(value);
  return (
    Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value
  );
});

// One account per workspace. A quote belongs to its row and its date. Changing an
// assumption on another row cannot revalue a historical settlement.
export const transactionSchema = z
  .object({
    id: z.string().min(1).max(100),
    date: dateSchema,
    label: z.string().trim().min(1).max(80),
    amount: z
      .bigint()
      .refine((n) => n !== 0n && n > -(10n ** 18n) && n < 10n ** 18n),
    currency: z.string().refine(isCurrency),
    kind: z.enum(["income", "expense", "invoice", "bill", "subscription"]),
    status: z.enum(["settled", "planned"]),
    settlement: z.bigint().optional(),
    transferId: z.string().min(1).max(100).optional(),
    transferCandidate: z.boolean().optional(),
    quote: z
      .object({
        source: z.literal("Frankfurter"),
        observed: dateSchema,
        fetched: dateSchema,
      })
      .optional(),
    rate: z
      .string()
      .refine((value) => !!decimal(value)?.n)
      .optional(),
    source: z.string().min(1).max(120),
  })
  .refine(
    (row) =>
      (row.settlement === undefined ||
        (row.status === "settled" &&
          (row.settlement === 0n ||
            row.settlement > 0n === row.amount > 0n))) &&
      (!row.quote ||
        (!!row.rate &&
          row.quote.observed <= row.date &&
          row.quote.observed <= row.quote.fetched)) &&
      row.amount > 0n === (row.kind === "income" || row.kind === "invoice"),
  );
export type Transaction = z.infer<typeof transactionSchema>;
export const transactionsSchema = z
  .array(transactionSchema)
  .max(500)
  .refine((rows) => new Set(rows.map((row) => row.id)).size === rows.length);

export const settledValue = (row: Transaction, accountCurrency = "USD") =>
  row.currency !== accountCurrency &&
  row.status === "settled" &&
  row.settlement !== undefined
    ? row.settlement
    : accountValue(row.amount, row.currency, accountCurrency, row.rate, true);

// Positive day indices even before 1970. All calendar arithmetic stays in UTC.
const epoch = Date.UTC(1899, 11, 31);
export const dayNumber = (date: string) =>
  (Date.parse(date) - epoch) / 86400000;
export const isoDay = (day: number) =>
  new Date(epoch + day * 86400000).toISOString().slice(0, 10);
const short = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const full = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});
export function dateLabel(day: number, long = false) {
  return (long ? full : short).format(epoch + day * 86400000);
}
export function receipt(rows: Transaction[], selected?: string) {
  return rows
    .filter(
      (row) =>
        row.amount > 0n &&
        row.status === "planned" &&
        !row.transferId &&
        !row.transferCandidate,
    )
    .sort((a, b) => a.date.localeCompare(b.date))
    .find((row) => !selected || row.id === selected);
}
export function firstDate(rows: Transaction[]) {
  return (
    rows.map((row) => row.date).sort()[0] ??
    new Date().toISOString().slice(0, 10)
  );
}
