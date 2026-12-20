import { firstSpendDay, forecast } from "./forecast";
import type { Ledger } from "./ledger";
import { basketSchema, type BasketItem, type Scenario } from "./scenarios";
import { dayNumber, isoDay } from "./transactions";

const march = dayNumber("2027-03-01") - 1;

/** Find a safe schedule, changing as few dates as possible, then minimizing
 * the total wait. An exact search is small for up to six purchases. */
export function scheduleBasket(
  ledger: Ledger,
  plan: Scenario,
  items: BasketItem[],
) {
  const personal = ledger.space === "Personal";
  if (
    !basketSchema.safeParse(items).success ||
    (!personal && items.some((item) => !item.date.startsWith("2027-03-")))
  )
    return null;
  const base = forecast(ledger, { ...plan, basket: undefined });
  if (base.blocked || base.breach) return null;
  const { series } = base;
  const lastDay = personal ? dayNumber("2199-12-31") : march + 31;
  const requested = items.map((item) => dayNumber(item.date));
  const earliest = new Map<bigint, number>();

  // Different orders often reach the same cumulative spend.
  function available(cost: bigint) {
    const known = earliest.get(cost);
    if (known !== undefined) return known;
    const first =
      firstSpendDay(series, ledger.reserve, cost) + (personal ? 0 : march);
    earliest.set(cost, first);
    return first;
  }

  // Within a given posting order, the earliest possible date for each item
  // cannot make any later item worse. Visit earlier rows first to break ties.
  const dates: number[] = [];
  let best: number[] | undefined;
  let fewest = Infinity;
  let shortest = Infinity;
  function visit(
    mask: number,
    previous: number,
    spent: bigint,
    moved: number,
    wait: number,
  ) {
    if (moved > fewest || (moved === fewest && wait >= shortest)) return;
    if (!mask) {
      best = dates.slice();
      fewest = moved;
      shortest = wait;
      return;
    }
    for (let i = 0; i < items.length; i++) {
      const bit = 1 << i;
      if (!(mask & bit)) continue;
      const total = spent + items[i].amount;
      const date = Math.max(previous, requested[i], available(total));
      if (date > lastDay || (items[i].fixed && date !== requested[i])) continue;
      dates[i] = date;
      const delay = date - requested[i];
      visit(mask ^ bit, date, total, moved + Number(delay > 0), wait + delay);
    }
  }
  visit((1 << items.length) - 1, 0, 0n, 0, 0);
  if (!best) return null;
  const schedule = best.map((day, i) => ({ ...items[i], date: isoDay(day) }));
  const result = forecast(ledger, { ...plan, basket: schedule });
  return result.blocked || result.breach ? null : { schedule, result };
}
