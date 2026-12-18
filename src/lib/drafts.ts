import { amountText, formatAmount } from "./currencies";
import { advanceDay } from "./scenarios";
import { dateLabel, dayNumber } from "./transactions";

export type DraftLanguage = "en" | "es" | "fr" | "ta";

const locales = { en: "en-US", es: "es-ES", fr: "fr-FR", ta: "ta-IN" };

function paymentAmount(
  value: bigint,
  currency: string,
  language: DraftLanguage,
) {
  if (language === "en") return formatAmount(value, currency);
  // Format the integer as a bigint. Only the currency table determines
  // precision, even for amounts larger than Number.MAX_SAFE_INTEGER.
  const [whole, fraction = ""] = amountText(value, currency).split(".");
  return new Intl.NumberFormat(locales[language], {
    style: "currency",
    currency,
    minimumFractionDigits: fraction.length,
    maximumFractionDigits: fraction.length,
  })
    .formatToParts(BigInt(whole))
    .map((part) => (part.type === "fraction" ? fraction : part.value))
    .join("");
}

// This module sees only the proposed payment terms. A ledger, account,
// merchant, source record or reason for the advance has no place in a draft.
function splitRequest(
  language: DraftLanguage,
  invoice: boolean,
  total: string,
  first: string,
  remaining: string,
  by: string,
  due: string,
) {
  switch (language) {
    case "en":
      return `Could we split the ${total} ${invoice ? "invoice" : "payment"} into ${first} by ${by} and ${remaining} on ${due}? The total stays the same. Would those dates work for you?`;
    case "es":
      return `¿Podríamos dividir ${invoice ? "la factura" : "el pago"} de ${total} en dos partes? Serían ${first} a más tardar el ${by} y ${remaining} el ${due}. El total no cambia. ¿Le vienen bien esas fechas?`;
    case "fr":
      return `Pourriez-vous ${invoice ? "régler la facture de" : "verser"} ${total} en deux fois ? Un premier versement de ${first} au plus tard le ${by}, puis ${remaining} le ${due}. Le montant total reste le même. Ces dates vous conviendraient-elles ?`;
    case "ta":
      return `${invoice ? "விலைப்பட்டியலில் உள்ள" : "செலுத்த வேண்டிய"} ${total} தொகையை இரண்டு தவணைகளில் செலுத்த முடியுமா? ${by} தேதிக்குள் ${first} தொகையையும், ${due} அன்று மீதமுள்ள ${remaining} தொகையையும் செலுத்தலாமா? மொத்தத் தொகை மாறாது. இந்தத் தேதிகள் உங்களுக்கு வசதியாக இருக்குமா?`;
  }
}

export function sampleDraft(
  invoice: bigint,
  early: bigint,
  remainder: bigint,
  invoiceDay: number,
  language: DraftLanguage,
) {
  const date = new Intl.DateTimeFormat(locales[language], {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
  const march = (day: number) => date.format(Date.UTC(2027, 2, day));
  const euros = (value: bigint) => paymentAmount(value, "EUR", language);
  if (!remainder)
    return fullRequest(
      language,
      euros(early),
      march(advanceDay),
      march(invoiceDay),
    );
  return splitRequest(
    language,
    true,
    euros(invoice),
    euros(early),
    euros(remainder),
    march(advanceDay),
    march(invoiceDay),
  );
}

export function personalDraft(
  currency: string,
  early: bigint,
  remainder: bigint,
  earlyDate: string,
  payOn: string,
  language: DraftLanguage,
) {
  const date = new Intl.DateTimeFormat(locales[language], {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const when = (iso: string) =>
    language === "en"
      ? dateLabel(dayNumber(iso), true)
      : date.format(Date.parse(iso));
  const native = (value: bigint) => paymentAmount(value, currency, language);
  const first = native(early);
  const by = when(earlyDate);
  const due = when(payOn);
  if (remainder)
    return splitRequest(
      language,
      false,
      native(early + remainder),
      first,
      native(remainder),
      by,
      due,
    );
  return fullRequest(language, first, by, due);
}
function fullRequest(
  language: DraftLanguage,
  first: string,
  by: string,
  due: string,
) {
  switch (language) {
    case "en":
      return `Could you send the ${first} payment by ${by} instead of ${due}?`;
    case "es":
      return `¿Podría enviarme el pago de ${first} a más tardar el ${by} en lugar del ${due}?`;
    case "fr":
      return `Pourriez-vous verser ${first} au plus tard le ${by} au lieu du ${due} ?`;
    case "ta":
      return `${due} தேதிக்குப் பதிலாக ${by} தேதிக்குள் ${first} தொகையை அனுப்ப முடியுமா?`;
  }
}
