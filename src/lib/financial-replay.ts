import {
  balanceAt,
  itemsOn,
  monthOf,
  sameMonth,
  weeks,
  type Month,
} from "./cash-calendar";
import type { Posting } from "./forecast";
import { isoDay } from "./transactions";

export type ReplayDay = {
  day: number;
  iso: string;
  opening: bigint;
  balance: bigint;
  low: bigint;
  events: Posting[];
};

/** Offer months with activity, including distant projections without
 * requiring the user to step through years of empty months. */
export function replayMonths(series: readonly Posting[], personal: boolean) {
  const months: Month[] = [];
  for (const point of series) {
    if (point.id === "opening" || !point.delta) continue;
    const month = monthOf(personal ? isoDay(point.day) : "2027-03-01");
    const last = months.at(-1);
    if (!last || !sameMonth(last, month)) months.push(month);
  }
  return months;
}

/** The first month starts when the ledger opens. Later months inherit the
 * previous close. Keep posting order so a same-day receipt can't hide a dip. */
export function replayDays(
  series: readonly Posting[],
  month: Month,
  personal: boolean,
): ReplayDay[] {
  const days: ReplayDay[] = [];
  if (!series.length) return days;
  for (const { day, iso, inMonth } of weeks(month, personal).flat()) {
    if (!inMonth || day === null || day < series[0].day) continue;
    const opening = balanceAt(series, day - 1) ?? series[0].balance;
    const events = itemsOn(series, day);
    const balance = events.at(-1)?.balance ?? opening;
    const low = events.reduce(
      (value, point) => (point.balance < value ? point.balance : value),
      day === series[0].day ? opening : balance,
    );
    days.push({ day, iso, opening, balance, low, events });
  }
  return days;
}
