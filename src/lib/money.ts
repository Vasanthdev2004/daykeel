export const precision = { USD: 2, EUR: 2, JPY: 0, KWD: 3 } as const;
export type Currency = keyof typeof precision;
export type Rates = { eur: string; jpy: string };

export function decimal(value: string, expanded = false) {
  // A planned percentage shock can add four decimal places. Keep all of
  // them until final settlement, while user and network inputs stay limited.
  const syntax = expanded ? /^\d{1,10}(\.\d{1,12})?$/ : /^\d{1,9}(\.\d{1,8})?$/;
  if (!syntax.test(value)) return null;
  const n = BigInt(value.replace(".", ""));
  return { n, d: 10n ** BigInt(value.split(".")[1]?.length ?? 0) };
}

// The sign is applied after rounding. No floating point on the settlement path.
export function convert(
  amount: bigint,
  from: Currency,
  to: Currency,
  rate: string,
  inverse = false,
) {
  const r = decimal(rate);
  if (!r?.n) return null;
  const n = amount * (inverse ? r.d : r.n) * 10n ** BigInt(precision[to]);
  const d = (inverse ? r.n : r.d) * 10n ** BigInt(precision[from]);
  return n < 0n ? -((-n + d / 2n) / d) : (n + d / 2n) / d;
}

export function settle(amount: bigint, currency: string, rates: Rates) {
  if (currency === "USD") return amount;
  if (currency !== "EUR" && currency !== "JPY") return null;
  return currency === "EUR"
    ? convert(amount, "EUR", "USD", rates.eur)
    : convert(amount, "JPY", "USD", rates.jpy, true);
}

export function units(amount: bigint, currency: Currency = "USD") {
  const scale = 10n ** BigInt(precision[currency]);
  const abs = amount < 0n ? -amount : amount;
  const fraction = abs % scale;
  return (
    (amount < 0n ? "-" : "") +
    (abs / scale).toString() +
    (fraction
      ? "." + fraction.toString().padStart(precision[currency], "0")
      : "")
  );
}

export function money(amount: bigint, currency: Currency = "USD") {
  const [whole, fraction] = units(
    amount < 0n ? -amount : amount,
    currency,
  ).split(".");
  return (
    (amount < 0n ? "−" : "") +
    { USD: "$", EUR: "€", JPY: "¥", KWD: "KWD " }[currency] +
    BigInt(whole).toLocaleString("en-US") +
    (fraction ? "." + fraction : "")
  );
}
