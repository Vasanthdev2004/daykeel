import { isCurrency, minorDigits, parseAmount } from "./currencies";

export type ReceiptPrice = { amount: bigint; currency: string };

const symbols: Record<string, string> = {
  $: "USD",
  US$: "USD",
  C$: "CAD",
  CA$: "CAD",
  A$: "AUD",
  NZ$: "NZD",
  HK$: "HKD",
  S$: "SGD",
  "€": "EUR",
  "£": "GBP",
  "₹": "INR",
  RS: "INR",
  "RS.": "INR",
  "¥": "JPY",
  "₩": "KRW",
};

function currencyFor(token: string | undefined, account: string) {
  if (!token) return;
  const code = token.toUpperCase();
  if (code === "$" && /^(CAD|AUD|NZD|SGD|HKD|MXN)$/.test(account))
    return account;
  if (code === "¥" && account === "CNY") return account;
  return symbols[code] ?? (isCurrency(code) ? code : undefined);
}

// Decimals are parsed directly to minor units. Only strip separators that
// form valid groups, including Indian lakh/crore grouping.
function readAmount(raw: string, code: string) {
  const value = raw.replaceAll(" ", "");
  const places = minorDigits(code);
  const last = Math.max(value.lastIndexOf(","), value.lastIndexOf("."));
  const fraction = last >= 0 && value.length - last - 1 <= places;
  const whole = fraction ? value.slice(0, last) : value;
  const digits = fraction ? value.slice(last + 1) : "";
  if (fraction && whole.includes(value[last])) return null;
  if (
    !/^\d+$/.test(whole) &&
    !/^\d{1,3}([,.])\d{3}(?:\1\d{3})*$/.test(whole) &&
    !(code === "INR" && /^\d{1,2}(?:,\d{2})+,\d{3}$/.test(whole))
  )
    return null;
  return parseAmount(
    whole.replace(/[,.]/g, "") + (digits ? "." + digits : ""),
    code,
  );
}

const total =
  /\b(?:grand\s*total|total(?:\s+due)?|amount\s+(?:due|paid|payable)|balance\s+due|to\s+pay)\b/i;
const ignore =
  /\b(?:sub[\s-]*total|sales tax|tax|gst|vat|shipping|change|cash|tendered|refund|discount|savings|card number|phone|barcode|qty|quantity|sku)\b/i;
const priceLabel = /\b(?:price|now|sale|amount)\b/i;

/** Treat OCR as untrusted suggestions. Do not fill in a price when equally
 * plausible amounts disagree, or salvage line items from a malformed total. */
export function receiptDetails(text: string, account: string) {
  const lines = text
    .normalize("NFKC")
    .split(/\r?\n/)
    .slice(0, 500)
    .map((line) => line.slice(0, 300).replace(/\s+/g, " ").trim())
    .filter(Boolean);
  let name = "";
  let rank = 0;
  const prices = new Map<string, ReceiptPrice>();
  let afterTotal = false;
  for (const line of lines) {
    const followsTotal = afterTotal;
    afterTotal = false;
    if (ignore.test(line)) continue;
    const isTotal = total.test(line) || followsTotal;
    if (
      !name &&
      !isTotal &&
      !/^(receipt|order|invoice|date|tel|www\.|https?:|price\b)/i.test(line)
    ) {
      const title = line
        .replace(
          /(?:\s+(?:[A-Z]{3}\s*)?|^)[£$€₹¥₩]?\s*[\d., ]+(?:\s*[A-Z]{3})?$/,
          "",
        )
        .trim();
      if (/\p{L}{2}/u.test(title)) name = title.slice(0, 80);
    }
    if (isTotal && rank < 3) {
      rank = 3;
      prices.clear();
    }
    afterTotal = total.test(line) && !/\d/.test(line);
    for (const match of line.matchAll(/\d+(?: \d{3}\b)*(?:[.,]\d+)*/g)) {
      const raw = match[0];
      const before = line.slice(0, match.index).trimEnd();
      const after = line.slice(match.index + raw.length).trimStart();
      const leading =
        /(?:^|\s|:)((?:US|CA?|A|NZ|HK|S)?\$|Rs\.?|[A-Z]{3}|[£€₹¥₩])$/i.exec(
          before,
        )?.[1];
      const trailing = /^([A-Z]{3}\b|[£$€₹¥₩])/i.exec(after)?.[1];
      const explicit =
        currencyFor(leading, account) ?? currencyFor(trailing, account);
      if (
        /[-−/(]\s*(?:[A-Z]{3}|[$£€₹¥₩])?$/i.test(before) ||
        /^[%/)]/.test(after) ||
        /^[.,][^\d\s]/.test(after)
      )
        continue;
      const score = isTotal
        ? 3
        : priceLabel.test(line)
          ? 2
          : explicit || /[.,]/.test(raw)
            ? 1
            : 0;
      if (!score || score < rank) continue;
      const currency = explicit ?? account;
      const amount = readAmount(raw, currency);
      if (!amount || amount < 0n) continue;
      if (score > rank) {
        rank = score;
        prices.clear();
      }
      prices.set(currency + amount, { currency, amount });
    }
  }
  const candidates = Array.from(prices.values()).slice(0, 5);
  return {
    name,
    candidates,
    price: candidates.length === 1 ? candidates[0] : undefined,
  };
}

/** Bound the image sent to WASM, even for high resolution phone cameras.
 * Use this same local canvas as the review preview. */
export async function drawReceipt(
  file: File,
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
) {
  const bitmap = await createImageBitmap(file);
  try {
    signal.throwIfAborted();
    const scale = Math.min(
      2,
      2400 / Math.max(bitmap.width, bitmap.height),
      Math.max(1, 1200 / bitmap.width),
    );
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw Error("Canvas unavailable");
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  } finally {
    bitmap.close();
  }
}

export async function readReceipt(
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  progress: (value: number) => void,
) {
  const { createWorker, OEM, PSM } = await import("tesseract.js");
  signal.throwIfAborted();
  const assets = "/offline/assets";
  const worker = await createWorker("eng", OEM.LSTM_ONLY, {
    workerPath: assets + "/worker.min.js",
    workerBlobURL: false,
    corePath: assets,
    langPath: assets,
    gzip: false,
    cacheMethod: "none",
    logger: ({ status, progress: value }) => {
      if (!signal.aborted && status === "recognizing text")
        progress(Math.round(value * 100));
    },
    // Rejections are surfaced to the review form by the failed job.
    errorHandler: () => {},
  });
  const stop = () => void worker.terminate();
  signal.addEventListener("abort", stop, { once: true });
  try {
    signal.throwIfAborted();
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
    const result = await worker.recognize(canvas);
    return result.data.text;
  } finally {
    signal.removeEventListener("abort", stop);
    stop();
  }
}
