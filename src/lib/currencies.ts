import { decimal } from "./money";

// SIX ISO 4217 List One, published 2026-09-17. Group currency and fund
// codes by CcyMnrUnts, omitting entries with no code or a nonnumeric minor unit.
// https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml
const digits = new Map<string, number>();
function addCodes(places: number, codes: string) {
  for (const code of codes.trim().split(/\s+/)) digits.set(code, places);
}
addCodes(
  0,
  "BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX UYI VND VUV XAF XOF XPF",
);
addCodes(
  2,
  `
  AED AFN ALL AMD AOA ARS AUD AWG AZN BAM BBD BDT BMD BND BOB BOV BRL BSD
  BTN BWP BYN BZD CAD CDF CHE CHF CHW CNY COP COU CRC CUP CVE CZK DKK DOP
  DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GTQ GYD HKD HNL HTG HUF
  IDR ILS INR IRR JMD KES KGS KHR KPW KYD KZT LAK LBP LKR LRD LSL MAD MDL
  MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MXV MYR MZN NAD NGN NIO NOK NPR
  NZD PAB PEN PGK PHP PKR PLN QAR RON RSD RUB SAR SBD SCR SDG SEK SGD SHP
  SLE SOS SRD SSP STN SVC SYP SZL THB TJS TMT TOP TRY TTD TWD TZS UAH USD
  USN UYU UZS VED VES WST XAD XCD XCG YER ZAR ZMW ZWG
`,
);
addCodes(3, "BHD IQD JOD KWD LYD OMR TND");
addCodes(4, "CLF UYW");

export const currencyCodes: readonly string[] = Object.freeze(
  [...digits.keys()].sort(),
);
export function isCurrency(code: string): boolean {
  return digits.has(code);
}

export function minorDigits(code: string): number {
  const places = digits.get(code);
  if (places === undefined) throw new RangeError("Unsupported currency");
  return places;
}

// Bound persisted amounts to 18 minor digits. Callers must resolve grouping,
// decimal separators and currency symbols before passing a plain decimal.
export function parseAmount(text: string, code: string): bigint | null {
  const places = digits.get(code);
  const match = /^([+-]?)(\d{1,18})(?:\.(\d{1,4}))?$/.exec(text);
  if (places === undefined || !match) return null;
  const [, sign, whole, fraction = ""] = match;
  if (fraction.length > places) return null;
  const amount = BigInt(whole + fraction.padEnd(places, "0"));
  if (amount >= 10n ** 18n) return null;
  return sign === "-" ? -amount : amount;
}

export function amountText(amount: bigint, code: string): string {
  const places = minorDigits(code);
  const scale = 10n ** BigInt(places);
  const abs = amount < 0n ? -amount : amount;
  const fraction = abs % scale;
  return (
    (amount < 0n ? "-" : "") +
    (abs / scale).toString() +
    (fraction ? "." + fraction.toString().padStart(places, "0") : "")
  );
}

const prefixes: Record<string, string> = {
  USD: "$",
  EUR: "€",
  JPY: "¥",
  GBP: "£",
  INR: "₹",
  KRW: "₩",
  CAD: "CA$",
  AUD: "A$",
  CNY: "CN¥",
  NZD: "NZ$",
  HKD: "HK$",
  SGD: "S$",
};
export function formatAmount(amount: bigint, code: string): string {
  const [whole, fraction] = amountText(
    amount < 0n ? -amount : amount,
    code,
  ).split(".");
  return (
    (amount < 0n ? "−" : "") +
    (prefixes[code] ?? code + " ") +
    BigInt(whole).toLocaleString("en-US") +
    (fraction ? "." + fraction : "")
  );
}

// Quote account units per one native unit. Round only the final settlement,
// half up on the magnitude so reversing the transaction negates it exactly.
export function accountValue(
  amount: bigint,
  code: string,
  accountCurrency: string,
  rate?: string,
  expanded = false,
): bigint | null {
  if (!isCurrency(code) || !isCurrency(accountCurrency)) return null;
  if (code === accountCurrency) return amount;
  const quote = decimal(rate ?? "", expanded);
  if (!quote?.n) return null;
  const numerator =
    (amount < 0n ? -amount : amount) *
    quote.n *
    10n ** BigInt(minorDigits(accountCurrency));
  const denominator = quote.d * 10n ** BigInt(minorDigits(code));
  const result = (numerator + denominator / 2n) / denominator;
  return amount < 0n ? -result : result;
}

export function usdValue(
  amount: bigint,
  code: string,
  rate?: string,
): bigint | null {
  return accountValue(amount, code, "USD", rate);
}
