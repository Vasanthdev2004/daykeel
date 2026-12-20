import type { WhatIf, WhatIfPoint } from "./agent-answers";
import type { Posting } from "./forecast";
import { dayNumber } from "./transactions";

/** A calendar month. month counts from 0, as Date does. */
export type Month = { year: number; month: number };

export type Cell = {
  iso: string;
  // The forecast's day for this date, or null when the plan has no such day.
  day: number | null;
  inMonth: boolean;
};

const DAY = 86400000;
// The samples hold March 2027 only and count its days from 1.
const sampleMonth = "2027-03-";

/** The forecast's day for a date. Personal counts days from 1899-12-31, the
 * samples count the days of March 2027. */
export function dayKey(iso: string, personal: boolean): number | null {
  if (personal) return dayNumber(iso);
  return iso.startsWith(sampleMonth) ? Number(iso.slice(8)) : null;
}

export function monthOf(iso: string): Month {
  return { year: Number(iso.slice(0, 4)), month: Number(iso.slice(5, 7)) - 1 };
}

export const sameMonth = (a: Month, b: Month) =>
  a.year === b.year && a.month === b.month;

/** Monday-first weeks that cover the month, padded with the days around it. */
export function weeks(m: Month, personal: boolean): Cell[][] {
  const first = Date.UTC(m.year, m.month, 1);
  const offset = (new Date(first).getUTCDay() + 6) % 7;
  const length = new Date(Date.UTC(m.year, m.month + 1, 0)).getUTCDate();
  const count = Math.ceil((offset + length) / 7) * 7;
  const rows: Cell[][] = [];
  for (let i = 0; i < count; i++) {
    const at = new Date(first + (i - offset) * DAY);
    const iso = at.toISOString().slice(0, 10);
    const inMonth = at.getUTCMonth() === m.month;
    if (i % 7 === 0) rows.push([]);
    rows.at(-1)!.push({
      iso,
      inMonth,
      day: inMonth ? dayKey(iso, personal) : null,
    });
  }
  return rows;
}

/** Every month from the first to the last of the given dates. */
export function monthsBetween(from: string, to: string, cap = 36): Month[] {
  const start = monthOf(from < to ? from : to);
  const end = monthOf(from < to ? to : from);
  const out: Month[] = [];
  let { year, month } = start;
  while (
    out.length < cap &&
    (year < end.year || (year === end.year && month <= end.month))
  ) {
    out.push({ year, month });
    month++;
    if (month > 11) {
      month = 0;
      year++;
    }
  }
  return out;
}

/** The balance at the end of a day, or null before the plan starts. */
export function balanceAt(
  series: readonly { day: number; balance: bigint }[],
  day: number,
): bigint | null {
  let balance: bigint | null = null;
  for (const point of series) {
    if (point.day > day) break;
    balance = point.balance;
  }
  return balance;
}

/** What happens on a day: every posting that moves the balance, without the
 * opening balance. */
export function itemsOn(series: readonly Posting[], day: number) {
  return series.filter(
    (point) => point.day === day && point.delta !== 0n && point.id !== "opening",
  );
}

/** The dial positions of a movable item, keyed by forecast day. */
export function targets(dial: WhatIf, personal: boolean) {
  const out = new Map<number, WhatIfPoint>();
  for (const point of dial.points) {
    const action = point.step.action;
    if (!("date" in action) || !action.date) continue;
    const day = dayKey(action.date, personal);
    if (day !== null) out.set(day, point);
  }
  return out;
}
