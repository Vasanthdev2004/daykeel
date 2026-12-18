import { amountText, formatAmount, parseAmount } from "./currencies";
import {
  personalFields,
  sampleFields,
  type allFields,
} from "./dashboard-catalog";
import { forecast } from "./forecast";
import { spaces, type Ledger } from "./ledger";
import { adjustable, inWindow } from "./planning";
import { advanceDay, clientLimit, type Scenario } from "./scenarios";
import {
  dateSchema,
  dayNumber,
  firstDate,
  isoDay,
  receipt,
} from "./transactions";

export type FieldId = (typeof allFields)[number];
export function isFormField(
  value: string,
  personal: boolean,
): value is FieldId {
  return (personal ? personalFields : sampleFields).some((id) => id === value);
}

// Only the field list comes from the layout. All values, transaction IDs and
// actions stay local. A draft is the set of user edits since the last apply.
export type FormDraft = Partial<
  Record<Exclude<FieldId, "skipRenewals"> | "advanceDate", string>
> & { skipRenewals?: string[] };
const sampleDate = (day: number) => "2027-03-" + String(day).padStart(2, "0");

export function formPreview(
  l: Ledger,
  p: Scenario,
  fields: readonly FieldId[],
  draft: FormDraft,
) {
  const personal = l.space === "Personal";
  const own = p.personal ?? {};
  const has = (id: FieldId) => fields.includes(id) && isFormField(id, personal);
  const currency = personal ? l.accountCurrency : "JPY";
  const payments = l.transactions.filter(
    (row) => adjustable(row) && row.amount > 0n,
  );
  const renewals = l.transactions.filter(
    (row) => adjustable(row) && row.kind === "subscription",
  );
  const currentPayment = receipt(payments, own.paymentId);
  const payment =
    has("payment") && draft.payment !== undefined
      ? payments.find((row) => row.id === draft.payment)
      : currentPayment;
  const paused =
    payment &&
    own.planning?.leave &&
    inWindow(payment.date, own.planning.leave);
  const changedPayment = !!payment && payment.id !== currentPayment?.id;
  const payOn = (!changedPayment && own.payOn) || payment?.date || "";
  const split = changedPayment ? undefined : own.advance;
  const advanceCurrency = payment?.currency ?? "EUR";
  const ceiling = personal
    ? payment
      ? (clientLimit(p, payment) ?? payment.amount)
      : 0n
    : (p.cap ?? spaces[l.space].income);
  const due = (has("payDate") ? draft.payDate : undefined) ?? payOn;
  const purchaseDate = personal
    ? (own.spendOn ?? firstDate(l.transactions))
    : sampleDate(p.purchase);
  const advanceDate = personal
    ? (draft.advanceDate ??
      split?.date ??
      (dateSchema.safeParse(due).success ? isoDay(dayNumber(due) - 1) : ""))
    : sampleDate(advanceDay);
  const values = {
    price: draft.price ?? amountText(p.price, currency),
    purchaseDate: draft.purchaseDate ?? purchaseDate,
    invoiceDate: draft.invoiceDate ?? sampleDate(p.invoice),
    payDate: due,
    advance:
      draft.advance ??
      amountText(personal ? (split?.amount ?? 0n) : p.early, advanceCurrency),
    advanceDate,
    skipRenewals: draft.skipRenewals ?? own.skipped ?? [],
  };
  const patch: Partial<Scenario> = {};
  const errors: Partial<Record<keyof FormDraft, string>> = {};
  function validDate(
    id: "purchaseDate" | "invoiceDate" | "payDate" | "advanceDate",
  ) {
    if (
      dateSchema.safeParse(values[id]).success &&
      (personal || values[id].startsWith("2027-03-"))
    )
      return true;
    errors[id] = personal
      ? "Choose a valid date from 1900 to 2199."
      : "Choose a date in March 2027.";
    return false;
  }
  function money(id: "price" | "advance", code: string) {
    const amount = parseAmount(values[id].trim(), code);
    if (amount !== null && amount >= 0n) return amount;
    errors[id] = "Enter a nonnegative amount in " + code + ".";
    return null;
  }
  if (has("price")) {
    const amount = money("price", currency);
    if (amount !== null && amount !== p.price) patch.price = amount;
  }
  const changes: NonNullable<Scenario["personal"]> = {};
  if (
    has("purchaseDate") &&
    validDate("purchaseDate") &&
    values.purchaseDate !== purchaseDate
  ) {
    if (p.locked) errors.purchaseDate = "The purchase date is locked.";
    else if (personal) changes.spendOn = values.purchaseDate;
    else patch.purchase = Number(values.purchaseDate.slice(-2));
  }
  if (
    has("invoiceDate") &&
    validDate("invoiceDate") &&
    values.invoiceDate !== sampleDate(p.invoice)
  ) {
    patch.invoice = Number(values.invoiceDate.slice(-2));
  }

  if (has("skipRenewals") && draft.skipRenewals) {
    const skipped = new Set(values.skipRenewals);
    const before = new Set(own.skipped);
    if ([...skipped].some((id) => !renewals.some((row) => row.id === id))) {
      errors.skipRenewals = "Only planned renewals can be skipped.";
    } else if (
      before.size !== skipped.size ||
      [...skipped].some((id) => !before.has(id))
    ) {
      changes.skipped = [...skipped];
    }
  }

  const advance =
    has("advance") && (!personal || (payment && !paused))
      ? money("advance", advanceCurrency)
      : null;
  if (advance !== null && advance > ceiling) {
    errors.advance =
      "The most you can request is " +
      formatAmount(ceiling, advanceCurrency) +
      ".";
  }
  if (!personal) {
    if (advance !== null && advance !== p.early) patch.early = advance;
    if (
      (patch.invoice ?? p.invoice) <= advanceDay &&
      (patch.early ?? p.early) > 0n
    ) {
      if (has("advance"))
        errors.advance =
          "Set the advance to zero or move the invoice past March 11.";
      else
        errors.invoiceDate =
          "The remaining payment must follow the March 11 advance.";
    }
  } else if (
    has("payment") &&
    draft.payment !== undefined &&
    (!payment || (changedPayment && paused))
  ) {
    errors.payment = "Choose an available planned payment.";
  } else if (payment && !paused) {
    if (changedPayment) {
      changes.paymentId = payment.id;
      changes.payOn = undefined;
      changes.advance = undefined;
    }
    if (has("payDate") && validDate("payDate") && due !== payOn) {
      changes.paymentId = payment.id;
      changes.payOn = due === payment.date ? undefined : due;
    }
    if (
      advance !== null &&
      (advance !== (split?.amount ?? 0n) ||
        (advance > 0n && advanceDate !== split?.date))
    ) {
      changes.paymentId = payment.id;
      changes.advance =
        advance > 0n ? { amount: advance, date: advanceDate } : undefined;
    }
    if (
      (advance ?? split?.amount ?? 0n) > 0n &&
      (has("advance") || has("payDate"))
    ) {
      if (has("advance") && validDate("advanceDate") && advanceDate >= due)
        errors.advanceDate = "Choose a date before the remaining payment.";
      if (!has("advance") && split && split.date >= due)
        errors.payDate =
          "The remaining payment must follow the advance on " +
          split.date +
          ".";
    }
  }
  if (Object.keys(changes).length) patch.personal = { ...own, ...changes };
  const valid = Object.keys(errors).length === 0;
  const result = valid ? forecast(l, { ...p, ...patch }) : null;
  const changed = Object.keys(patch).length > 0;
  return {
    values,
    currency,
    advanceCurrency,
    ceiling,
    payment,
    payments,
    paused,
    renewals,
    changedPayment,
    errors,
    changed,
    patch,
    result,
  };
}
