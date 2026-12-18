import { accountValue, minorDigits } from "./currencies";
import { forecast } from "./forecast";
import type { Ledger } from "./ledger";
import { decimal } from "./money";
import { clientLimit, setClientLimit, type Scenario } from "./scenarios";
import { isoDay, receipt, type Transaction } from "./transactions";

// Sum floor((a*i + b) / m) for 0 <= i < count. Remove whole multiples
// first, then count the remaining lattice points by column instead of row.
// Each swap reduces the divisor, like Euclid's algorithm.
function floorSum(count: bigint, a: bigint, b: bigint, m: bigint) {
  let sum = 0n;
  for (;;) {
    sum += ((a / m) * count * (count - 1n)) / 2n + (b / m) * count;
    a %= m;
    b %= m;
    const top = a * count + b;
    if (top < m) return sum;
    count = top / m;
    b = top % m;
    [m, a] = [a, m];
  }
}

// Rounding two parts independently can change their combined settlement.
// For a fixed invoice, the sum of the two floors takes at most two adjacent
// values. Count the larger outcomes in a range to find the first one without
// visiting every native minor unit, even when the rate is very small.
function nextLargerSettlement(
  tx: Transaction,
  account: string,
  start: bigint,
  current: bigint,
) {
  if (tx.currency === account || start === tx.amount) return null;
  const rate = decimal(tx.rate ?? "", true);
  if (!rate?.n) return null;
  // Half-up settlement of i native minor units is floor((a*i + b)/(2*b)).
  const a = 2n * rate.n * 10n ** BigInt(minorDigits(account));
  const b = rate.d * 10n ** BigInt(minorDigits(tx.currency));
  const m = 2n * b;
  const total = tx.amount;
  const upper = (a * total + 2n * b) / m;
  if (current >= upper) return null;
  const prefix = (count: bigint) => floorSum(count, a, b, m);
  const before = prefix(start + 1n);
  const remainders = prefix(total - start);
  function hasLarger(end: bigint) {
    // Early amounts start+1..end pair with remainders total-end..total-start-1.
    const sum = prefix(end + 1n) - before + remainders - prefix(total - end);
    return sum > current * (end - start);
  }
  if (!hasLarger(total)) return null;
  let lo = start + 1n;
  let hi = total;
  while (lo < hi) {
    const mid = (lo + hi) / 2n;
    if (hasLarger(mid)) hi = mid;
    else lo = mid + 1n;
  }
  return lo;
}

export function solveAdvance(ledger: Ledger, plan: Scenario) {
  if (ledger.space !== "Personal" || !plan.personal) return null;
  const selected = receipt(ledger.transactions, plan.personal.paymentId);
  if (!selected) return null;
  const personal = {
    ...plan.personal,
    paymentId: selected.id,
    advance: undefined,
  };
  const base = forecast(ledger, { ...plan, personal });
  if (base.blocked || !base.breach || base.breach.day <= base.series[0].day)
    return null;
  const index = base.series.findIndex((row) => row.id === "tx:" + selected.id);
  if (index < 0 || base.breach.day > base.series[index].day) return null;
  const transaction = base.series[index].transaction!;
  const due = isoDay(base.series[index].day);
  const date = isoDay(base.breach.day - 1);
  const total = transaction.amount;
  const cash = (n: bigint) =>
    accountValue(
      n,
      transaction.currency,
      ledger.accountCurrency,
      transaction.rate,
      true,
    )!;
  const check = (amount: bigint) =>
    amount === 0n
      ? base
      : forecast(ledger, {
          ...plan,
          personal: { ...personal, advance: { amount, date } },
        });

  // The advance must repair every posting up to the original receipt,
  // including debits before a same-day credit. This part is monotone.
  let gap = 0n;
  for (const row of base.series.slice(0, index)) {
    const short = ledger.reserve - row.balance;
    if (short > gap) gap = short;
  }
  if (!gap || cash(total) < gap) return null;
  let amount = 1n;
  let hi = total;
  while (amount < hi) {
    const mid = (amount + hi) / 2n;
    if (cash(mid) >= gap) hi = mid;
    else amount = mid + 1n;
  }

  let result = check(amount);
  if (!result.blocked && result.breach && result.gap === 1n) {
    const next = nextLargerSettlement(
      transaction,
      ledger.accountCurrency,
      amount,
      cash(amount) + cash(total - amount),
    );
    if (next === null) return null;
    amount = next;
    result = check(amount);
  }
  if (result.blocked || result.breach) return null;
  const less = check(amount - 1n);
  if (less.blocked || !less.breach) return null;
  const limit = clientLimit(plan, selected);
  return {
    limit,
    // Keep the mathematical minimum for explanations, but never present it
    // as a request when the client cannot meet it. FX settles each leg.
    atLimit: limit !== null && limit < amount ? check(limit) : null,
    amount,
    date,
    remainder: total - amount,
    transaction,
    due,
    result,
    less,
  };
}

export function applyClientLimit(
  ledger: Ledger,
  plan: Scenario,
  row: Transaction,
  limit: bigint | null,
) {
  const selected = setClientLimit(plan, row, limit);
  if (limit === null) return selected;
  const needed = solveAdvance(ledger, selected);
  // Show the actual consequence at the ceiling if it falls short. Never
  // silently accept a larger request when there is room below the ceiling.
  return needed?.atLimit
    ? setClientLimit(selected, row, limit, needed.date)
    : selected;
}

export function previewRenewals(
  ledger: Ledger,
  plan: Scenario,
  needed: NonNullable<ReturnType<typeof solveAdvance>>,
  today: string,
) {
  if (!needed.atLimit || needed.limit === null || !plan.personal) return [];
  const skipped = plan.personal.skipped ?? [];
  const rows = ledger.transactions
    .filter(
      (row) =>
        row.kind === "subscription" &&
        row.status === "planned" &&
        !row.transferId &&
        !row.transferCandidate &&
        row.amount < 0n &&
        row.date >= today &&
        row.date <= needed.due &&
        !skipped.includes(row.id),
    )
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 8);
  const options = [];
  for (const row of rows) {
    const test = {
      ...plan,
      personal: {
        ...plan.personal,
        advance: undefined,
        skipped: [...skipped, row.id],
      },
    };
    const projected = forecast(ledger, test);
    if (projected.blocked) continue;
    const split = projected.breach ? solveAdvance(ledger, test) : null;
    if (projected.breach && (!split || split.atLimit || split.date < today))
      continue;
    options.push({ row, plan: test, amount: split?.amount ?? 0n });
    if (options.length === 2) break;
  }
  return options;
}
