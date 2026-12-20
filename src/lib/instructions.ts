import { applyClientLimit, solveAdvance } from "./advance";
import { isCurrency, parseAmount } from "./currencies";
import { sample, spaces, type Ledger } from "./ledger";
import { blocks } from "./layout-language";
import {
  adjustable,
  inWindow,
  planningSchema,
  type Planning,
  type PlanningFocus,
} from "./planning";
import {
  advanceDay,
  clientLimit,
  original,
  type PersonalPlan,
  type Scenario,
} from "./scenarios";
import { maximumPrice } from "./solver";
import {
  dateSchema,
  dayNumber,
  firstDate,
  isoDay,
  receipt,
  type Transaction,
} from "./transactions";

// Bind dates before looking for prices. Neither a date nor a duration can
// supply digits to a money field, even when a question combines controls.
const months = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
const month =
  "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const ordinal =
  "first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth twentieth".split(
    " ",
  );
ordinal.push(
  ...ordinal.slice(0, 9).map((n) => "twenty-" + n),
  "thirtieth",
  "thirty-first",
);
const day = String.raw`(?:\d+(?:st|nd|rd|th)?|${ordinal.join("|")})`;
const calendar = new RegExp(
  String.raw`\b(?:\d{4}-\d+-\d+|(?:${month} (?:the )?${day}|${day} (?:of )?${month})(?: \d{4})?|\d+(?:st|nd|rd|th))\b`,
  "g",
);
const counts =
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(
    " ",
  );
const duration = new RegExp(
  String.raw`\b(\d+|a|${counts.join("|")})(?: |-)(day|week)s?\b`,
  "g",
);

function dateOf(token: string, anchor?: string) {
  if (/^\d{4}-/.test(token)) return token;
  const year = token.match(/\b\d{4}$/)?.[0] ?? anchor?.slice(0, 4);
  const name = token.match(new RegExp(month))?.[0];
  const number = name
    ? months.indexOf(name.slice(0, 3)) + 1
    : Number(anchor?.slice(5, 7));
  const word = token
    .replace(new RegExp(month), "")
    .replace(/\b(?:the|of|\d{4})\b/g, "")
    .trim();
  const d = parseInt(word, 10) || ordinal.indexOf(word) + 1;
  return [
    year,
    String(number).padStart(2, "0"),
    String(d).padStart(2, "0"),
  ].join("-");
}

function timing(q: string, anchor?: string) {
  const dates = q.match(calendar) ?? [];
  const datesRemoved = q.replace(calendar, " ");
  const intervals = [...datesRemoved.matchAll(duration)];
  if (
    dates.length + intervals.length > 1 ||
    /\d[/-]\d/.test(datesRemoved) ||
    (dates.length && /\b(before|after|between|since)\b/.test(q))
  )
    return null;
  const date = dates[0] && dateOf(dates[0], anchor);
  if (date && !dateSchema.safeParse(date).success) return null;
  let days: number | undefined;
  if (intervals.length) {
    const [, count, unit] = intervals[0];
    const n =
      count === "a"
        ? 1
        : /^\d+$/.test(count)
          ? Number(count)
          : counts.indexOf(count);
    const prefix = datesRemoved.slice(0, intervals[0].index);
    if (
      n > 999 ||
      /[-+−.,]\s*$/.test(prefix) ||
      /\b(before|after|or|within|every|per)\b/.test(q) ||
      !/\b(late|later|delay(?:ed)?|postpone[ds]?|push|move|shift|wait|early|earlier|sooner|ahead|bring forward)\b/.test(
        q,
      )
    )
      return null;
    const earlier = /\b(early|earlier|sooner|ahead|bring forward)\b/.test(q);
    days = n * (unit === "week" ? 7 : 1) * (earlier ? -1 : 1);
  }
  const rest = datesRemoved.replace(duration, " ").trim();
  if (
    /\b(days?|weeks?|months?|years?|today|tomorrow|yesterday)\b/.test(rest) &&
    (delayed.test(rest) || /\d|\b(move|shift|pays?|buy)\b/.test(rest))
  )
    return null;
  return { date, days, rest };
}

const units: Record<string, string> = {
  $: "USD",
  "€": "EUR",
  "¥": "JPY",
  "£": "GBP",
  "₹": "INR",
  "₩": "KRW",
  ca$: "CAD",
  a$: "AUD",
  "cn¥": "CNY",
  nz$: "NZD",
  hk$: "HKD",
  s$: "SGD",
  dollars: "USD",
  euros: "EUR",
  yen: "JPY",
  pounds: "GBP",
  rupees: "INR",
};

function unitCode(s?: string) {
  // TRY and ALL are also common English words.
  return (
    s &&
    s !== "try" &&
    s !== "all" &&
    (units[s] ?? (isCurrency(s.toUpperCase()) ? s.toUpperCase() : undefined))
  );
}

function amount(q: string, unit: string) {
  const numbers = [...q.matchAll(/\d+(?:[.,]\d+)*/g)];
  if (numbers.length !== 1) return null;
  const [match] = numbers;
  const before = q.slice(0, match.index).trimEnd();
  const after = q.slice(match.index! + match[0].length);
  if (
    !/^\d+(?:,\d{3})*(?:\.\d+)?$/.test(match[0]) ||
    /[.+,−-]$/.test(before) ||
    /^[\w.,%+-]/.test(after) ||
    /^\s*(?:million|billion|thousand|hundred|lakh|crore|cents?|percent|[kmb])\b/.test(
      after,
    )
  )
    return null;
  const prefix = before.match(
    /(?:\b(?:ca|a|cn|nz|hk|s)?[$¥]|[$€¥£₹₩]|\b[a-z]{3})$/,
  )?.[0];
  const suffix = after
    .trimStart()
    .match(/^(dollars|euros|yen|pounds|rupees|[a-z]{3})\b/)?.[0];
  const left = unitCode(prefix);
  const right = unitCode(suffix);
  if ((left && left !== unit) || (right && right !== unit)) return null;
  if (left && /[+−$€¥£₹₩-]\s*$/.test(before.slice(0, -prefix!.length)))
    return null;
  if (
    !left &&
    !right &&
    ((after.trim() && !/^(?:on|at|by|for|in|instead)\b/.test(after.trim())) ||
      !/\b(spend|costs?|price|budget|cap|advance|early payment)(?: (?:to|at|of|is|for))?$/.test(
        before,
      ))
  )
    return null;
  return parseAmount(match[0].replaceAll(",", ""), unit);
}

const purchase =
  /\b(camera|laptop|purchase|buy|buying|bought|spend|spending|afford|budget|price|costs?)\b/;
const payment =
  /\b(payment|client|invoice|freelance|pays?|paid|income|salary|payday|paycheck|wages|deposit|receipt)\b/;
const delayed =
  /\b(late|later|delay(?:ed)?|postpone[ds]?|push(?:ed)? back|put off|wait)\b/;
const restore =
  /\b(restore|reset|original date|on time|back to normal|as scheduled)\b/;
const remove = /\b(no|without|remove|clear|cancel|undo|drop)\b/;
const reserve =
  /\b(reserve|floor|buffer|minimum balance|keep(?:ing)? (?:at least )?[$€¥£₹₩\d])\b/;

function sampleEdits(
  clauses: string[],
  code: string,
  plan: Scenario,
  ledger: Ledger,
) {
  const base = original(ledger);
  const total = spaces[ledger.space].income;
  const edits: Partial<Scenario> = {};
  for (const q of clauses) {
    const parsed = timing(q, "2027-03");
    if (!parsed || (parsed.date && !parsed.date.startsWith("2027-03-")))
      return null;
    const { date, days, rest } = parsed;
    const when = date ? Number(date.slice(-2)) : undefined;
    const hasAmount = /\d/.test(rest);
    const buying =
      purchase.test(q) ||
      (when && /\b(?:keep|lock)\b/.test(q) && !payment.test(q));
    const capped =
      /\b(cap(?:s|ped)?|at most|no more than|up to|only|maximum advance)\b/.test(
        q,
      );
    const advance =
      (/\b(advance|upfront|up front|early|split)\b/.test(q) ||
        (when === advanceDay &&
          /\b(collect|ask|request|receive|try)\b/.test(q))) &&
      days === undefined;
    if (reserve.test(rest) && hasAmount) {
      if (when || days !== undefined || amount(rest, "USD") !== ledger.reserve)
        return null;
      continue;
    }
    if (
      /\b(rent|renewal|opening balance|bill)\b/.test(q) &&
      (when || days !== undefined || hasAmount)
    )
      return null;
    if (buying) {
      const unlock =
        /\b(unlock|unfix|flexible|can move|allow .* to move)\b/.test(q);
      const lock =
        !/\bprice\b/.test(q) &&
        /\b(keep|lock|fixed|locked|can't move|cannot move|don't move|do not move|must stay|stays)\b/.test(
          q,
        );
      if (lock || unlock) {
        if (
          (lock && unlock) ||
          (edits.locked !== undefined && edits.locked !== lock)
        )
          return null;
        edits.locked = lock;
      }
      if (
        payment.test(q) &&
        !/\bpay for\b/.test(q) &&
        (when || days !== undefined || hasAmount)
      )
        return null;
      if (hasAmount || (restore.test(q) && /\bprice\b/.test(q))) {
        const price = hasAmount ? amount(rest, "JPY") : base.price;
        if (price === null || edits.price !== undefined) return null;
        edits.price = price;
      }
      const day =
        when ??
        (days !== undefined
          ? plan.purchase + days
          : restore.test(q) && !/\bprice\b/.test(q)
            ? base.purchase
            : undefined);
      if (day !== undefined) {
        if (
          edits.purchase !== undefined ||
          day < 1 ||
          day > 31 ||
          ((plan.locked || /\b(can't|cannot|don't|do not) move\b/.test(q)) &&
            edits.locked !== false &&
            day !== plan.purchase)
        )
          return null;
        edits.purchase = day;
      }
      continue;
    }
    if ((capped || advance) && (hasAmount || remove.test(q))) {
      if (when && when !== advanceDay) return null;
      const value = hasAmount ? amount(rest, "EUR") : null;
      if (hasAmount && (value === null || value > total)) return null;
      if (capped) {
        if (edits.cap !== undefined) return null;
        edits.cap = value;
      } else {
        if (edits.early !== undefined) return null;
        edits.early = value ?? 0n;
      }
      continue;
    }
    if (
      advance &&
      when &&
      !/\b(pays?|arrives?|due|lands?|settles?)\b/.test(q)
    ) {
      if (when !== advanceDay) return null;
      continue;
    }
    if (payment.test(q)) {
      if (hasAmount && amount(rest, "EUR") !== total) return null;
      const day =
        when ??
        (days !== undefined
          ? base.invoice + days
          : restore.test(q)
            ? base.invoice
            : delayed.test(q) && !/\b(keep|show|review|compare)\b/.test(q)
              ? 19
              : undefined);
      if (day !== undefined) {
        if (edits.invoice !== undefined || day < 1 || day > 31) return null;
        edits.invoice = day;
      }
    } else if (hasAmount || when || days !== undefined) return null;
  }
  const next = { ...plan, ...edits };
  if (edits.early === undefined) {
    if (
      next.invoice !== plan.invoice ||
      (code.includes(blocks.price) && clauses.some((q) => purchase.test(q)))
    )
      next.early = 0n;
    if (next.cap !== null && next.early > next.cap) next.early = next.cap;
  }
  if (
    next.early > (next.cap ?? total) ||
    (next.early > 0n && next.invoice <= advanceDay)
  )
    return null;
  return next;
}

const words = (s: string) =>
  " " +
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim() +
  " ";

// Compare whole local labels, or their distinctive part ("Acme invoice"
// also matches "Acme"). Never interpret an ID supplied by the model.
function mentions(q: string, rows: Transaction[]) {
  const text = words(q);
  return rows.filter((row) => {
    const label = words(row.label);
    const name = label
      .replace(
        /\b(?:client|invoice|payment|renewal|subscription|income|monthly)\b/g,
        "",
      )
      .trim()
      .replace(/\s+/g, " ");
    return text.includes(label) || (name && text.includes(" " + name + " "));
  });
}

function selectedPayment(q: string, rows: Transaction[], selected?: string) {
  const named = mentions(q, rows);
  if (named.length) return named.length === 1 ? named[0] : undefined;
  // No merchant match. Only a generic request may fall back to the
  // selection or a sole eligible receipt. "Delay X" must never move Y.
  const unknown = words(q)
    .replace(
      /\b(?:a|an|the|my|our|your|i|we|me|us|please|what|will|would|could|can|is|was|be|it|that|this|now|just|instead|by|on|in|for|to|from|until|back|payment|payday|paycheck|client|pays?|paid|invoice|receipt|income|salary|wages|deposit|planned|expected|incoming|selected|current|freelance|due|date|timing|comes?|arrives?|lands?|gets?|settles?|move|shift|push|delay|delayed|late|later|earlier|early|sooner|postpone|restore|reset|original|time|as|scheduled|normal|bring|forward|ahead)\b/g,
      "",
    )
    .trim();
  if (unknown) return undefined;
  if (/\b(?:client|invoice)\b/.test(q))
    rows = rows.filter((row) => row.kind === "invoice");
  if (/\b(?:salary|payday|paycheck|wages)\b/.test(q))
    rows = rows.filter((row) => row.kind === "income");
  const current = rows.find((row) => row.id === selected);
  if (current) return current;
  return rows.length === 1 ? rows[0] : undefined;
}

// The price and the advance can have the same currency, so check who
// offered the amount and what it refers to before reading the digits.
function clientOffer(rest: string, incoming: Transaction[], row?: Transaction) {
  const prefix = rest.slice(0, rest.search(/\d/)).trimEnd();
  const payer = prefix.match(
    /^(.+?)\s+(?:(?:can|will|could|would) )?(?:only )?(?:do|manage|send|pay|offer|advance|say)(?:s|ed)?\b/,
  )?.[1];
  if (
    row &&
    payer &&
    !purchase.test(payer) &&
    !/^(they|can)$/.test(payer) &&
    selectedPayment(payer, incoming, row.id)?.id !== row.id
  )
    return null;

  const currency = row?.currency ?? "EUR";
  const extraCode = unitCode(prefix.match(/\b([a-z]{3})\s*[$€¥£₹₩]$/)?.[1]);
  if (
    (extraCode && extraCode !== currency) ||
    reserve.test(rest) ||
    /\b(rent|renewal|bill|total|balance|remaining|remainder|fees|less|extra|plus|minus|another|additional)\b/.test(
      rest,
    ) ||
    /\b(?:i|we)(?: (?:can|could|will|would|only))* (?:pay|send|do|offer|manage)\b(?! for)/.test(
      prefix,
    ) ||
    /\b(spend|buy|price|costs?|budget)(?: (?:of|at|is|for|up to|at most|only))? (?:[a-z]{3} )?[$€¥£₹₩]?$/.test(
      prefix,
    ) ||
    !/\b(advance|upfront|up front|early|cap(?:s|ped)?|limit|offer(?:s|ed)?|counteroffer|only do|only manage|pays?|sends?|(?:they|client) (?:says|can do))\b/.test(
      rest,
    )
  )
    return null;
  return amount(rest, currency);
}

// A counteroffer changes just the advance. A date can confirm an existing
// term, never move it. Keep the purchase in place until the user applies a
// price in the editor, even when a lower price would fit the new offer.
function counterEdits(clauses: string[], plan: Scenario, ledger: Ledger) {
  const personal = plan.personal;
  const incoming = personal
    ? ledger.transactions.filter((r) => r.amount > 0n && adjustable(r))
    : [];
  const row = personal?.paymentId
    ? incoming.find((r) => r.id === personal.paymentId)
    : incoming.length === 1
      ? incoming[0]
      : undefined;
  const leave = personal?.planning?.leave;
  if (
    personal
      ? !row || (leave && inWindow(row.date, leave))
      : plan.invoice <= advanceDay
  )
    return null;

  const sampleDate = (day: number) => "2027-03-" + String(day).padStart(2, "0");
  const spendOn = personal
    ? (personal.spendOn ?? firstDate(ledger.transactions))
    : sampleDate(plan.purchase);
  const advanceOn = personal
    ? (personal.advance?.date ??
      plan.offerBase?.date ??
      solveAdvance(ledger, plan)?.date)
    : sampleDate(advanceDay);
  const total = row?.amount ?? spaces[ledger.space].income;
  let offer: bigint | undefined;
  let locked = plan.locked;
  for (const clause of clauses) {
    const q = clause.replace(/\b(?:can't|cannot|don't|do not) move\b/g, "lock");
    if (
      /\b(moves?|moved|delay|shift|postpone|unlock|restore|reset|without|remove|clear|cancel|skip|undo|or)\b/.test(
        q,
      )
    )
      return null;
    const keep = /\b(keep|lock|fixed|locked)\b/.test(q);
    const buying = purchase.test(q) || keep;
    const parsed = timing(q, buying ? spendOn : advanceOn);
    if (!parsed || parsed.days !== undefined) return null;
    const { date, rest } = parsed;
    const hasAmount = /\d/.test(rest);
    if (
      date &&
      (/\b(rent|renewal|bill)\b/.test(rest) ||
        date !== (buying && !hasAmount ? spendOn : advanceOn))
    )
      return null;
    if (!personal && keep && (date || purchase.test(q))) locked = true;
    if (!hasAmount) continue;

    const value = clientOffer(rest, incoming, row);
    if (offer !== undefined || value === null || value > total) return null;
    offer = value;
  }
  if (!personal)
    return offer === undefined
      ? { ...plan, locked }
      : { ...plan, locked, early: offer, cap: offer };
  if (!row || !advanceOn || advanceOn >= (personal.payOn ?? row.date))
    return null;
  if (offer === undefined)
    return { ...plan, personal: { ...personal, paymentId: row.id } };
  return {
    ...plan,
    // A zero offer removes the advance row. Retain its date so a later
    // edit still tests the same terms even after applying a lower price.
    ...(offer === 0n && {
      offerBase: {
        price: plan.offerBase?.price ?? plan.price,
        date: advanceOn,
      },
    }),
    personal: {
      ...personal,
      paymentId: row.id,
      advance: offer ? { amount: offer, date: advanceOn } : undefined,
    },
  };
}

function changeSubscription(
  q: string,
  personal: PersonalPlan,
  rows: Transaction[],
) {
  const skip = /\b(skip|omit|pause|exclude|cancel|drop)\b/.test(q);
  const include =
    /\b(restore|reinstate|resume|unskip|include|add back|bring back)\b/.test(q);
  if (!skip && !include) return false;
  const all =
    /\ball (?:my |the |planned )*(?:subscriptions|renewals|recurring charges)\b/.test(
      q,
    );
  const named = mentions(q, rows);
  if (
    !all &&
    !named.length &&
    !/\b(subscriptions?|renewals?|recurring)\b/.test(q)
  )
    return /\b(skip|unskip|reinstate)\b/.test(q) ? null : false;
  if ((skip && include) || (all && /\b(except|apart|but)\b/.test(q)))
    return null;
  if (!all && named.length !== 1) return null;
  if (/\d|\b(except|unless|before|after|only|or|next|last)\b/.test(q))
    return null;
  const skipped = new Set(personal.skipped);
  for (const row of all ? rows : named) {
    if (skip) skipped.add(row.id);
    else skipped.delete(row.id);
  }
  personal.skipped = [...skipped];
  return true;
}

function planningFocus(q: string): PlanningFocus | undefined {
  if (/\b(hir(?:e|ing)|payroll|employee|headcount)\b/.test(q)) return "hiring";
  if (
    /\b(leave|time off|months? off|weeks? off|sabbatical|vacation|income (?:pause|break|gap)|pause (?:my )?income)\b/.test(
      q,
    )
  )
    return "leave";
  if (/\b(debt|loans?|mortgage|credit card|repay(?:ment)?|payoff)\b/.test(q))
    return "debt";
  if (/\b(save|savings?|goals?|emergency fund)\b/.test(q)) return "savings";
  if (
    /\b(fx|currenc(?:y|ies)|exchange|forex|euro|yen|dollar|weaken\w*|strengthen\w*)\b/.test(
      q,
    )
  )
    return "fx";
}

// An incomplete question only opens the editor. A complete schedule must
// specify its own dates and pass the same validation as a manual entry.
function planningEdits(
  q: string,
  focus: PlanningFocus,
  current: Planning | undefined,
  ledger: Ledger,
  anchor?: string,
): Planning | null {
  const plan = { ...current, focus };
  const dates = (q.match(calendar) ?? []).map((token) => dateOf(token, anchor));
  if (dates.some((date) => !dateSchema.safeParse(date).success)) return null;
  const [start, end] = dates;
  if (dates.length !== (focus === "debt" ? 1 : 2)) return plan;
  if (q.includes("@")) return plan;
  let rest = q.replace(calendar, "@");
  if (end && !/\b(?:from|starting) @ (?:through|to|by) @/.test(rest))
    return plan;
  if (focus === "leave") {
    if (/\d|\bpaid\b/.test(rest)) return plan;
    plan.leave = { start, end };
  } else if (focus === "fx" || focus === "debt") {
    const rate = rest.match(/(?<![\d.,+-])(\d{1,3})(?:\.(\d{1,2}))?\s*%/);
    if (!rate) return plan;
    const bps = Number(rate[1]) * 100 + Number((rate[2] ?? "").padEnd(2, "0"));
    rest = rest.replace(rate[0], " ");
    if (focus === "debt") {
      const term = rest.match(/\b(\d{1,3}) months?\b/);
      if (
        !term ||
        !/\bapr\b/.test(q) ||
        !/\b(?:from|starting|first payment (?:on|due)) @/.test(rest)
      )
        return plan;
      const value = amount(rest.replace(term[0], " "), ledger.accountCurrency);
      if (value === null) return null;
      plan.debt = { start, amount: value, bps, months: Number(term[1]) };
    } else {
      const down = /\b(weakens?|falls?|drops?|down|decreases?)\b/.test(q);
      const up = /\b(strengthens?|rises?|up|increases?)\b/.test(q);
      if (down === up || !bps || /\d/.test(rest)) return plan;
      const tokens = rest
        .replace(/\beuros?\b/g, "eur")
        .replace(/\byen\b/g, "jpy")
        .split(" ");
      const currencies = new Set(
        ledger.transactions
          .filter(
            (row) =>
              adjustable(row) &&
              row.currency !== ledger.accountCurrency &&
              tokens.includes(row.currency.toLowerCase()),
          )
          .map((row) => row.currency),
      );
      if (currencies.size !== 1) return plan;
      plan.fx = {
        start,
        end,
        currency: [...currencies][0],
        bps: down ? -bps : bps,
      };
    }
  } else {
    if (!/\d/.test(rest)) return plan;
    const value = amount(rest, ledger.accountCurrency);
    if (value === null) return null;
    if (focus === "hiring") {
      const frequency = (["weekly", "biweekly", "monthly"] as const).filter(
        (f) => rest.split(" ").includes(f),
      );
      if (frequency.length !== 1) return plan;
      const previous = current?.hiring;
      if (previous?.locked && start !== previous.start) return null;
      if (previous?.firstPay && previous.firstPay !== previous.start)
        return plan;
      plan.hiring = {
        ...previous,
        start,
        end,
        firstPay: start,
        amount: value,
        frequency: frequency[0],
      };
    } else {
      if (/\b(monthly|weekly|per|each|every)\b/.test(rest)) return plan;
      plan.savings = { start, end, amount: value };
    }
  }
  const parsed = planningSchema.safeParse(plan);
  return parsed.success ? parsed.data : null;
}

function personalEdits(
  clauses: string[],
  code: string,
  plan: Scenario,
  ledger: Ledger,
) {
  const personal = { ...plan.personal };
  const next = { ...plan, personal };
  const q = clauses.join(" ");
  const rows = ledger.transactions;
  // Never infer a year from today's clock or silently pick one of several.
  const dates = rows.map((row) => row.date);
  const anchor = [7, 4]
    .map((n) => dates[0]?.slice(0, n))
    .find((s) => s && dates.every((d) => d.startsWith(s)));
  if (code.includes(blocks.planner)) {
    const focus = planningFocus(q);
    if (focus) {
      const planning = planningEdits(
        q,
        focus,
        personal.planning,
        ledger,
        anchor,
      );
      if (!planning) return null;
      personal.planning = planning;
      return next;
    }
  }
  const budget = code.includes(blocks.budget);
  const collection = code.includes(blocks.collection);
  const subscriptions = code.includes(blocks.subscriptions);
  if (!budget && !collection && !subscriptions) return next;
  const planned = rows.filter(adjustable);
  const incoming = planned.filter((row) => row.amount > 0n);
  const renewals = planned.filter(
    (row) => row.kind === "subscription" && row.amount < 0n,
  );
  let priced = false,
    dated = false,
    moved = false;
  for (const clause of clauses) {
    if (subscriptions) {
      const changed = changeSubscription(clause, personal, renewals);
      if (changed === null) return null;
      if (changed) continue;
      if (
        mentions(clause, renewals).length &&
        /\b(skip|reinstate|restore)\b/.test(q)
      )
        return null;
    }
    if (!collection && !budget) continue;
    const parsed = timing(clause, anchor);
    if (!parsed) return null;
    const { rest, date, days } = parsed;
    const hasAmount = /\d/.test(rest);
    if (reserve.test(rest) && hasAmount) {
      if (
        date ||
        days !== undefined ||
        amount(rest, ledger.accountCurrency) !== ledger.reserve
      )
        return null;
      continue;
    }
    const buying = purchase.test(clause);
    const named = mentions(clause, incoming).length > 0;
    const paying = payment.test(clause) || named;
    const reset = restore.test(clause);
    if (buying && paying && (date || days !== undefined || hasAmount))
      return null;
    if (budget && buying) {
      if (
        days !== undefined ||
        ((date || hasAmount) &&
          /\b(rent|bill|salary|income|deposit|reserve)\b/.test(rest))
      )
        return null;
      if (
        hasAmount ||
        /\b(remove|cancel|clear) (?:the |my |proposed )*purchase\b/.test(rest)
      ) {
        const price = hasAmount ? amount(rest, ledger.accountCurrency) : 0n;
        if (priced || price === null) return null;
        next.price = price;
        priced = true;
        if (price && !personal.spendOn) personal.spendOn = firstDate(rows);
      }
      if (date || reset) {
        if (dated) return null;
        personal.spendOn = date || undefined;
        dated = true;
      }
    } else if (collection && (date || days !== undefined || reset || named)) {
      if (
        moved ||
        hasAmount ||
        buying ||
        /\b(advance|split|draft)\b/.test(rest)
      )
        return null;
      const row = selectedPayment(rest, incoming, personal.paymentId);
      if (!row) return null;
      const payOn =
        date ||
        (days !== undefined ? isoDay(dayNumber(row.date) + days) : undefined);
      if (payOn && !dateSchema.safeParse(payOn).success) return null;
      if (row.id !== personal.paymentId || reset || payOn) {
        personal.paymentId = row.id;
        personal.payOn = payOn;
        personal.advance = undefined;
      }
      moved = true;
    } else if (date || days !== undefined || hasAmount) return null;
  }
  return next;
}

function normalized(question: string) {
  return question
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, " ")
    .replace(
      /\b(?:can't|cannot|can not) (?:pay|send|advance) more than\b/g,
      "can only advance",
    )
    .trim();
}

// Read a currency only where the user names the spending unit. The question
// may also mention a reserve, bill or purchase in a different currency.
function spendingUnit(word?: string) {
  const unit = unitCode(word?.replace(/^(euro|dollar|pound)$/, "$1s"));
  return typeof unit === "string" && isCurrency(unit) ? unit : undefined;
}

// Keep the quantity, "in …" and short follow-up paths on the same token.
function spendingQuestion(question: string) {
  return normalized(question).replace(/\bu\.?s\.? dollars?\b/g, "usd");
}

function quantityUnit(q: string) {
  return spendingUnit(
    q.match(
      /\bhow (?:many|much) (?:(?:extra|additional|more) )?(?:in )?((?:ca|a|cn|nz|hk|s)?\p{Sc}(?!\d)|[a-z]+\b)/u,
    )?.[1],
  );
}

// A dated spending question asks about a new debit. An undated budget
// question can still refer to the purchase already in the decision.
// undefined leaves other questions to the agent, null asks for one date.
export function extraSpendingDate(
  question: string,
  anchor: string,
  followUp = false,
) {
  const q = spendingQuestion(question)
    .replace(/\b([a-z]{3})\. (?=\d)/g, "$1 ")
    .replace(/, (?=\d{4}\b)/g, " ");
  // A short reply such as "What about the 20th?" can supply another day,
  // but a new question or an edit must still go through its own checks.
  const justDate =
    followUp &&
    !q
      .replace(calendar, "")
      .replace(
        /\b(?:today|tomorrow|yesterday|and|what|how|about|on|instead|please|the)\b|[\s?!,.]/g,
        "",
      );
  // "How many" can count days or items as well as currency units.
  const asksLimit =
    (quantityUnit(q) ||
      /\b(?:how much|maximum|max|limit|room|safe|available|what (?:extra|more))\b/.test(
        q,
      )) &&
    /\b(?:spend|(?:extra|additional|safe|maximum|max) spending|spending (?:limit|room)|afford)\b/.test(
      q,
    ) &&
    !/\b(?:did|spent|was|were|history|instead|replace|reschedule|move|record|log|if (?!i keep|we keep)|assuming)\b/.test(
      q,
    );
  if (!asksLimit && !justDate) return undefined;
  const dates = q.match(calendar) ?? [];
  const relative = q.match(/\b(?:today|tomorrow|yesterday)\b/g) ?? [];
  if (/\b\d{1,2}\/\d{1,2}\b/.test(q)) return null;
  if (!dates.length && !relative.length) return undefined;
  if (
    dates.length + relative.length !== 1 ||
    /\b(?:between|through|until|before)\b/.test(q)
  )
    return null;
  const date = dates[0]
    ? dateOf(dates[0], anchor)
    : isoDay(
        dayNumber(anchor) +
          (relative[0] === "tomorrow"
            ? 1
            : relative[0] === "yesterday"
              ? -1
              : 0),
      );
  return dateSchema.safeParse(date).success ? date : null;
}

function inCurrency(q: string) {
  for (const match of q.matchAll(
    /\bin ((?:ca|a|cn|nz|hk|s)?\p{Sc}(?!\d)|[a-z]+\b)/gu,
  )) {
    const currency = spendingUnit(match[1]);
    if (currency) return { currency, phrase: match[0] };
  }
}

export function extraSpendingCurrency(question: string) {
  const q = spendingQuestion(question);
  return quantityUnit(q) ?? inCurrency(q)?.currency;
}

export function extraSpendingRequest(
  question: string,
  anchor: string,
  previous?: { extraSpendDate?: string | null; extraSpendCurrency?: string },
) {
  const q = spendingQuestion(question);
  const date = extraSpendingDate(q, anchor);
  if (date !== undefined) return { date, currency: extraSpendingCurrency(q) };
  if (previous?.extraSpendDate === undefined) return;

  // Only a short follow-up inherits context. A fresh question defaults to
  // the account currency even if the previous answer used another unit.
  const short = q.match(/^(?:(?:what|how) about )?(?:in )?(\S+?)[?!.]*$/);
  const unit = spendingUnit(short?.[1]);
  if (unit) return { date: previous.extraSpendDate, currency: unit };
  const named = inCurrency(q);
  const next = extraSpendingDate(
    named ? q.replace(named.phrase, "") : q,
    anchor,
    true,
  );
  if (next !== undefined)
    return {
      date: next,
      currency: named?.currency ?? previous.extraSpendCurrency,
    };
}

export function mentionsClientLimit(question: string) {
  const q = normalized(question);
  return (
    /\d/.test(q) &&
    /\b(advance|early|upfront|up front|client|invoice|they|pay|send|offer)\b/.test(
      q,
    ) &&
    /\b(only|cap(?:s|ped)?|at most|no more than|up to|maximum advance|(?:client|advance|payment) limit)\b/.test(
      q,
    )
  );
}

// A limit can be set even before a shortfall exists. Do not infer a second
// payer, a payment date, or a cash amount from the explanatory part.
function personalLimit(clauses: string[], plan: Scenario, ledger: Ledger) {
  const rows = ledger.transactions.filter(
    (r) => r.amount > 0n && adjustable(r),
  );
  const row = plan.personal?.paymentId
    ? receipt(rows, plan.personal.paymentId)
    : rows.length === 1
      ? rows[0]
      : undefined;
  if (!row || clauses.length !== 1) return null;
  const clause = clauses[0];
  const parsed = timing(clause, row.date);
  if (
    !parsed ||
    parsed.days !== undefined ||
    /\b(or|move|reset|remove|ignore|cancel|skip|drop|without)\b/.test(clause) ||
    purchase.test(clause)
  )
    return null;
  if (
    parsed.date &&
    parsed.date !==
      (plan.personal?.advance?.date ?? solveAdvance(ledger, plan)?.date)
  )
    return null;
  const value = clientOffer(parsed.rest, rows, row);
  if (value === null || value > row.amount) return null;
  return applyClientLimit(ledger, plan, row, value);
}

/** Interpret only user-supplied facts, against a snapshot of the current
 * decision. A rejected clause discards every proposed edit in the question. */
export function interpret(
  question: string,
  code: string,
  plan: Scenario,
  ledger?: Ledger,
): Scenario | null {
  let q = normalized(question);
  const limit = mentionsClientLimit(q);
  if (/\b(why|proof|prove|math|explain|calculation)\b/.test(q)) {
    if (!limit) return plan;
    const tail = q.search(
      /\b(?:explain|why|show (?:the )?(?:math|proof|calculation))\b/,
    );
    if (
      tail <= 0 ||
      /\d|\b(move|skip|remove|cancel|change|instead|unless)\b/.test(
        q.slice(tail),
      )
    )
      return null;
    q = q.slice(0, tail).replace(/(?:\band\b|[\s.,?!;—-])+$/, "");
  }
  // "Don't move the camera" is a lock. Other negations and exceptions
  // must not become affirmative commands when the clauses are separated.
  if (
    /\b(?:never|except|unless|apart from|all (?:my )?subscriptions but)\b/.test(
      q,
    ) ||
    /\b(?:not|don't|isn't|doesn't|won't|cannot|can't)\b(?! move\b)/.test(q)
  )
    return null;
  const clauses = q
    .replace(/\b([a-z]{3})\. (?=\d)/g, "$1 ")
    .replace(/, (?=\d{4}\b)/g, " ")
    .replace(
      /\b(twenty|thirty) (first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)\b/g,
      "$1-$2",
    )
    .split(
      /[;?!]|\.(?!\d)|,(?!\d)|\b(?:and|if|then|but|while|assuming)\b|(?=\bwithout\b)/,
    )
    .map((part) => part.trim())
    .filter(Boolean);
  if (
    clauses.some(
      (part) =>
        /\b(?:can't|cannot|don't|do not) move\b/.test(part) &&
        (plan.personal || !purchase.test(part)) &&
        (/\d/.test(part) || part.match(calendar) || part.match(duration)),
    )
  )
    return null;
  const account = ledger ?? sample(plan.personal ? "Personal" : "Studio");
  if (plan.personal && limit && !code.includes(blocks.counter)) {
    if (!code.includes(blocks.collection)) return null;
    return personalLimit(clauses, plan, account);
  }
  const next = code.includes(blocks.counter)
    ? counterEdits(clauses, plan, account)
    : plan.personal
      ? personalEdits(clauses, code, plan, account)
      : sampleEdits(clauses, code, plan, account);
  if (next?.personal?.advance && !limit) {
    const row = receipt(account.transactions, next.personal.paymentId);
    if (
      !row ||
      next.personal.advance.amount > (clientLimit(plan, row) ?? row.amount)
    )
      return null;
  }
  if (
    next &&
    /\b(?:use|apply|try) (?:the |my )?(?:spending |safe )?(?:limit|maximum)\b/.test(
      q,
    )
  ) {
    if (
      !ledger ||
      next.price !== plan.price ||
      !(code.includes(blocks.price) || code.includes(blocks.budget))
    )
      return null;
    const price = maximumPrice(ledger, next);
    if (price === null) return null;
    return { ...next, price };
  }
  return next;
}
