import { expect, test } from "vitest";
import { whatIf } from "../src/lib/agent-answers";
import {
  balanceAt,
  dayKey,
  itemsOn,
  monthsBetween,
  targets,
  weeks,
} from "../src/lib/cash-calendar";
import { forecast } from "../src/lib/forecast";
import { initial } from "../src/lib/tools";
import { dayNumber } from "../src/lib/transactions";

const today = "2027-03-01";
const studio = initial().Studio;
const plan = (id: string) => studio.tools.find((t) => t.id === id)!.plan;

test("weeks start on Monday and pad the month with the days around it", () => {
  // March 2027 starts on a Monday: five weeks, ending in April.
  const march = weeks({ year: 2027, month: 2 }, false);
  expect(march).toHaveLength(5);
  expect(march.every((row) => row.length === 7)).toBe(true);
  expect(march[0][0]).toEqual({ iso: "2027-03-01", inMonth: true, day: 1 });
  expect(march[4][2]).toEqual({ iso: "2027-03-31", inMonth: true, day: 31 });
  expect(march[4][3]).toEqual({ iso: "2027-04-01", inMonth: false, day: null });
  // December 2026 starts on a Tuesday. Personal days count from 1899-12-31.
  const december = weeks({ year: 2026, month: 11 }, true);
  expect(december[0][0]).toMatchObject({ iso: "2026-11-30", inMonth: false });
  expect(december[0][1]).toEqual({
    iso: "2026-12-01",
    inMonth: true,
    day: dayNumber("2026-12-01"),
  });
  // February 2027 fits four weeks exactly.
  expect(weeks({ year: 2027, month: 1 }, true)).toHaveLength(4);
});

test("the samples hold March 2027 only", () => {
  expect(dayKey("2027-03-12", false)).toBe(12);
  expect(dayKey("2027-04-01", false)).toBeNull();
  expect(dayKey("2027-04-01", true)).toBe(dayNumber("2027-04-01"));
});

test("months run across the year end in either order", () => {
  expect(monthsBetween("2026-11-15", "2027-02-02")).toEqual([
    { year: 2026, month: 10 },
    { year: 2026, month: 11 },
    { year: 2027, month: 0 },
    { year: 2027, month: 1 },
  ]);
  expect(monthsBetween("2027-02-02", "2026-11-15")).toHaveLength(4);
  expect(monthsBetween("2027-03-01", "2027-03-31")).toEqual([
    { year: 2027, month: 2 },
  ]);
});

test("a day shows its closing balance and what lands on it", () => {
  const f = forecast(studio.ledger, plan("purchase"));
  if (f.blocked) throw Error("blocked");
  // Before the first posting there is no balance; after it, the last one.
  expect(balanceAt(f.series, 0)).toBeNull();
  expect(balanceAt(f.series, 1)).toBe(f.series[0].balance);
  expect(balanceAt(f.series, 31)).toBe(f.final);
  // The opening balance is the start, not an item.
  expect(itemsOn(f.series, 1)).toEqual([]);
  expect(itemsOn(f.series, 12).map((p) => p.id)).toEqual(["rent"]);
});

test("every day a purchase can move to is a dial position keyed by its day", () => {
  const late = plan("timing");
  const [days] = whatIf(studio.ledger, late, ["cashflow"], today);
  const map = targets(days, false);
  expect([...map.keys()]).toEqual(Array.from({ length: 31 }, (_, i) => i + 1));
  expect(map.get(20)).toMatchObject({ safe: true, label: "Mar 20" });
  expect(map.get(late.purchase)!.safe).toBe(false);
  // The payment can only move later, and each position is a stress test.
  const [paid] = whatIf(studio.ledger, plan("purchase"), ["income"], today);
  const later = targets(paid, false);
  expect(Math.min(...later.keys())).toBe(plan("purchase").invoice + 1);
  expect([...later.values()].every((p) => p.step.test)).toBe(true);
});
