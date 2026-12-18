/* CSV reader adapted from T3 Tools Inc. packages/shared/src/delimitedPreview.ts
 * @ 0cf50e1. MIT, see LICENSE.shell. Reject malformed or truncated records
 * before preview. Financial mapping and validation are specific to What If. */
import { accountValue, isCurrency, parseAmount } from "./currencies";
import { dateSchema, type Transaction } from "./transactions";

export const csvByteLimit = 1024 * 1024;
type RecordRow = { line: number; cells: string[] };
export type CsvFile = { name: string; headers: string[]; rows: RecordRow[] };

export function parseCsv(input: string, name: string): CsvFile {
  if (input.length > csvByteLimit) throw Error("Choose a CSV up to 1 MB.");
  if (input.includes("\0") || input.includes("\ufffd"))
    throw Error("Export the file as UTF-8 and try again.");
  const text = input.replace(/^\ufeff/, "").replace(/\r\n?/g, "\n");
  // The first unquoted separator in the header determines the dialect.
  const sep = /^"?sep=([,;\t])"?\n/i.exec(text);
  let delimiter = sep?.[1];
  let line = sep ? 2 : 1;
  let rowStart = line;
  const rows: RecordRow[] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let closed = false;
  const malformed = () => Error("Check the quotes on line " + rowStart + ".");
  const endCell = () => {
    if (cell.length > 2000 || row.length >= 64)
      throw Error("Use up to 64 columns and 2,000 characters per cell.");
    row.push(cell.trim());
    cell = "";
    closed = false;
  };
  for (let index = sep?.[0].length ?? 0; index <= text.length; index++) {
    const char = text[index] ?? "\n";
    if (char === '"') {
      if (quoted && text[index + 1] === '"') {
        cell += '"';
        index++;
      } else {
        if (!quoted && (cell.trim() || closed)) throw malformed();
        closed = quoted;
        quoted = !quoted;
      }
      continue;
    }
    if (char === "\n") line++;
    if (!quoted && !delimiter && ",;\t".includes(char)) delimiter = char;
    if (!quoted && (char === delimiter || char === "\n")) {
      endCell();
      if (char === "\n") {
        if (row.some(Boolean)) rows.push({ line: rowStart, cells: row });
        if (rows.length > 501)
          throw Error("Choose a file with up to 500 transactions.");
        row = [];
        rowStart = line;
      }
    } else {
      if (closed && char.trim()) throw malformed();
      cell += char;
    }
  }
  if (quoted) throw malformed();
  const header = rows.shift();
  if (!header || header.cells.length < 3 || !rows.length)
    throw Error(
      "Include headers, dates, descriptions and signed amounts or debit and credit columns.",
    );
  return { name, headers: header.cells, rows };
}

const aliases = {
  date: [
    "date",
    "transactiondate",
    "posteddate",
    "postingdate",
    "duedate",
    "bookingdate",
  ],
  label: [
    "description",
    "label",
    "name",
    "merchant",
    "payee",
    "details",
    "memo",
    "narration",
  ],
  amount: ["amount", "signedamount", "transactionamount", "value", "netamount"],
  debit: [
    "debit",
    "debitamount",
    "debits",
    "dr",
    "withdrawal",
    "withdrawals",
    "withdrawalamount",
    "moneyout",
    "outflow",
  ],
  credit: [
    "credit",
    "creditamount",
    "credits",
    "cr",
    "deposit",
    "deposits",
    "depositamount",
    "moneyin",
    "inflow",
  ],
  currency: ["currency", "currencycode", "ccy", "iso", "isocode"],
  kind: ["kind", "type", "transactiontype"],
  status: ["status", "state"],
  rate: ["rate"],
};
export type CsvField = keyof typeof aliases;
// The amount picker also offers a two-column source. All actual positions are >= 0.
export const debitAndCredit = -2;
export type CsvMapping = {
  includeTransfers?: boolean;
  columns: Record<CsvField, number>;
  accountCurrency: string;
  defaultStatus: "planned" | "settled";
  currency: string;
  dateOrder: "iso" | "dmy" | "mdy";
  numbers: "plain" | "dot" | "comma";
};
export function suggestMapping(
  headers: string[],
  accountCurrency = "USD",
): CsvMapping {
  const names = headers.map((header) =>
    header.toLowerCase().replace(/[^a-z]/g, ""),
  );
  const columns = {} as CsvMapping["columns"];
  const code = accountCurrency.toLowerCase();
  for (const key of Object.keys(aliases) as CsvField[]) {
    const candidates =
      key === "rate"
        ? [
            code + "perunit",
            code + "pernativeunit",
            code + "rate",
            // The original USD schema also accepts "Rate". For other accounts,
            // only infer the quote direction when its currency is named.
            ...(code === "usd" ? aliases.rate : []),
          ]
        : aliases[key];
    const matches = names.flatMap((header, index) =>
      candidates.includes(header) ? [index] : [],
    );
    columns[key] = matches.length === 1 ? matches[0] : -1;
  }
  if (columns.debit >= 0 && columns.credit >= 0) {
    // A bank export can contain a converted amount alongside native debits
    // and credits. Ask the user to choose which source carries their currency.
    columns.amount = columns.amount >= 0 ? -1 : debitAndCredit;
  }
  return {
    columns,
    accountCurrency,
    defaultStatus: "planned",
    currency: "",
    dateOrder: "iso",
    numbers: "plain",
  };
}

// Never relabel an explicitly denominated quote when changing the mapping.
function incompatibleQuote(header: string, accountCurrency: string) {
  const name = header.toUpperCase().replace(/[^A-Z]/g, " ");
  const target = name
    .replaceAll(" ", "")
    .match(/^([A-Z]{3})(?:PER(?:NATIVE)?UNIT|RATE)$/)?.[1];
  if (target && isCurrency(target)) return target !== accountCurrency;
  if (
    accountCurrency !== "USD" &&
    /USD|US DOLLAR|\$/.test(header.toUpperCase())
  )
    return true;
  return name
    .split(" ")
    .some((token) => isCurrency(token) && token !== accountCurrency);
}

function parseDate(text: string, order: CsvMapping["dateOrder"]) {
  const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(text);
  let date: string;
  if (iso)
    date = [iso[1], iso[2].padStart(2, "0"), iso[3].padStart(2, "0")].join("-");
  else {
    const parts = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text);
    if (!parts) throw Error("Use a full date with a four-digit year.");
    if (order === "iso") throw Error("Choose day first or month first.");
    const [month, day] =
      order === "dmy" ? [parts[2], parts[1]] : [parts[1], parts[2]];
    date = [parts[3], month.padStart(2, "0"), day.padStart(2, "0")].join("-");
  }
  if (!dateSchema.safeParse(date).success)
    throw Error("Invalid date. Choose a day in 1900–2199.");
  return date;
}

function parseSigned(raw: string, code: string, format: CsvMapping["numbers"]) {
  let value = raw.replace(/^\(([^+-]+)\)$/, "-$1").replace(/^−/, "-");
  const symbol = /^([+-]?)([$¥€£₹])\s*/.exec(value);
  if (symbol) {
    const allowed = {
      $: [
        "USD",
        "AUD",
        "CAD",
        "NZD",
        "SGD",
        "HKD",
        "MXN",
        "ARS",
        "BBD",
        "CLP",
        "COP",
        "BZD",
        "TWD",
      ],
      "¥": ["JPY", "CNY"],
      "€": ["EUR"],
      "£": ["GBP"],
      "₹": ["INR"],
    }[symbol[2]];
    if (!allowed?.includes(code))
      throw Error("Currency symbol and code disagree.");
    value = symbol[1] + value.slice(symbol[0].length);
  }
  if (format === "comma")
    value = value.replace(/[.,]/g, (c) => (c === "," ? "." : ","));
  if (format !== "plain" && /^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(value))
    value = value.replaceAll(",", "");
  const amount = parseAmount(value, code);
  if (amount === null)
    throw Error("Check the amount, decimal separator and currency precision.");
  return amount;
}

function rowAmount(
  field: (key: CsvField) => string,
  currency: string,
  mapping: CsvMapping,
) {
  const read = (key: CsvField) =>
    parseSigned(field(key), currency, mapping.numbers);
  if (mapping.columns.amount !== debitAndCredit) {
    const amount = read("amount");
    if (amount === 0n) throw Error("Zero amount excluded.");
    return amount;
  }
  const debit = field("debit") ? read("debit") : 0n;
  const credit = field("credit") ? read("credit") : 0n;
  if (debit < 0n || credit < 0n || (debit === 0n) === (credit === 0n))
    throw Error(
      "Use one positive debit or credit. Leave the other blank or zero.",
    );
  return credit - debit;
}

type Candidate = Omit<Transaction, "id">;
export type CsvRow = RecordRow & {
  transaction?: Candidate;
  issue?: string;
  duplicate?: string;
  needsRate?: boolean;
};

function fingerprint(row: Candidate) {
  return JSON.stringify([
    row.date,
    row.label.trim().replace(/\s+/g, " ").toLowerCase(),
    row.currency,
    row.amount.toString(),
  ]);
}

function transaction(
  file: CsvFile,
  row: RecordRow,
  mapping: CsvMapping,
): Candidate {
  if (row.cells.length !== file.headers.length)
    throw Error("Column count differs from the header.");
  const field = (key: CsvField) => row.cells[mapping.columns[key]] ?? "";
  const label = field("label").replace(/\s+/g, " ");
  if (!label || label.length > 80)
    throw Error("Use a description of 1–80 characters.");
  const type = field("kind").toLowerCase();
  const transfer = row.cells.some((cell) =>
    /\b(transfers?|xfer|tfr)\b/i.test(cell),
  );
  if (transfer && !mapping.includeTransfers)
    throw Error("Transfer excluded to avoid double counting.");
  const date = parseDate(field("date"), mapping.dateOrder);
  const currency = (field("currency") || mapping.currency).toUpperCase();
  if (!currency) throw Error("Choose a default currency.");
  if (!isCurrency(currency))
    throw Error("Check the three-letter currency code.");
  const amount = rowAmount(field, currency, mapping);
  const kind =
    transfer || type === ""
      ? amount > 0n
        ? "income"
        : "expense"
      : type === "credit" || type === "cr"
        ? "income"
        : type === "debit" || type === "dr"
          ? "expense"
          : type;
  if (
    kind !== "income" &&
    kind !== "expense" &&
    kind !== "invoice" &&
    kind !== "bill" &&
    kind !== "subscription"
  )
    throw Error("Unknown kind. Choose “From sign” to infer it.");
  if ((kind === "income" || kind === "invoice") !== amount > 0n)
    throw Error("Use positive income and negative spending.");
  const status = field("status").toLowerCase() || mapping.defaultStatus;
  if (status !== "planned" && status !== "settled")
    throw Error("Status must be settled or planned.");
  const rate =
    mapping.numbers === "comma"
      ? field("rate").replace(",", ".")
      : field("rate");
  if (
    rate &&
    (currency === mapping.accountCurrency
      ? !/^1(\.0{1,8})?$/.test(rate)
      : accountValue(amount, currency, mapping.accountCurrency, rate) === null)
  )
    throw Error("Check the " + mapping.accountCurrency + " rate per unit.");
  return {
    date,
    label,
    amount,
    currency,
    kind,
    status,
    ...(transfer ? { transferCandidate: true } : {}),
    ...(rate && currency !== mapping.accountCurrency ? { rate } : {}),
    source: file.name.slice(0, 95) + " · line " + row.line,
  };
}

export function previewCsv(
  file: CsvFile,
  mapping: CsvMapping,
  existing: Transaction[],
) {
  const { date, label, amount, debit, credit, currency, kind, status, rate } =
    mapping.columns;
  const paired = amount === debitAndCredit;
  const required = [date, label, ...(paired ? [debit, credit] : [amount])];
  const indices = [...required, currency, kind, status, rate].filter(
    (index) => index >= 0,
  );
  if (new Set(indices).size !== indices.length)
    return { error: "Choose a different column for each field.", rows: [] };
  if (
    rate >= 0 &&
    incompatibleQuote(file.headers[rate], mapping.accountCurrency)
  )
    return {
      error:
        "Choose a rate in " +
        mapping.accountCurrency +
        " per unit or select “Enter later”.",
      rows: [],
    };
  if (required.some((index) => index < 0))
    return {
      error: paired
        ? "Map the date, description, debit and credit columns."
        : "Map the date, description and amount to continue.",
      rows: [],
    };
  const seen = new Map(
    existing.map((item) => [fingerprint(item), "Already in ledger"]),
  );
  const rows: CsvRow[] = file.rows.map((row) => {
    try {
      const item = transaction(file, row, mapping);
      const key = fingerprint(item);
      const duplicate = seen.get(key);
      if (!duplicate) seen.set(key, "Matches line " + row.line);
      return {
        ...row,
        transaction: item,
        duplicate,
        needsRate: item.currency !== mapping.accountCurrency && !item.rate,
      };
    } catch (error) {
      return {
        ...row,
        issue: error instanceof Error ? error.message : "Invalid row.",
      };
    }
  });
  return { error: null, rows };
}
