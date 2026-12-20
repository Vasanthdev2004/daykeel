import { expect, test } from "vitest";
import { replayDays, replayMonths } from "../src/lib/financial-replay";
import { balanceOn, forecast } from "../src/lib/forecast";
import { sample } from "../src/lib/ledger";
import { original } from "../src/lib/scenarios";
import { dayNumber, type Transaction } from "../src/lib/transactions";

const march = { year: 2027, month: 2 };
const studio = sample();

test("the sample replays each forecast close through month end without adding fictitious entries", () => {
  const f = forecast(studio, original(studio));
  if (f.blocked) throw Error("blocked");
  expect(replayMonths(f.series, false)).toEqual([march]);
  const days = replayDays(f.series, march, false);
  expect(days).toHaveLength(31);
  for (const d of days) expect(d.balance).toBe(balanceOn(f.series, d.day));
  expect(days[0]).toMatchObject({
    iso: "2027-03-01",
    balance: 250000n,
    events: [],
  });
  expect(days[4]).toMatchObject({ opening: 250000n, balance: 580000n });
  expect(days[7].events[0]).toMatchObject({ id: "purchase", delta: -120000n });
  expect(days.at(-1)).toMatchObject({ balance: 300000n, events: [] });
});

test("same-day debits can break the reserve before the closing balance recovers", () => {
  const f = forecast(studio, { ...original(studio), invoice: 12 });
  if (f.blocked) throw Error("blocked");
  const day = replayDays(f.series, march, false)[11];
  expect(day.events.map((e) => e.id)).toEqual(["rent", "invoice"]);
  expect(day).toMatchObject({
    opening: 130000n,
    low: -30000n,
    balance: 300000n,
  });
});

test("additional basket purchases appear at their approved dates in account units", () => {
  const f = forecast(studio, {
    ...original(studio),
    basket: [
      { name: "Lens", date: "2027-03-08", amount: 54000n },
      { name: "Tripod", date: "2027-03-20", amount: 12000n },
    ],
  });
  if (f.blocked) throw Error("blocked");
  const days = replayDays(f.series, march, false);
  expect(days[7].events.map((e) => e.label)).toEqual([
    "Camera purchase",
    "Lens",
  ]);
  expect(days[7].balance).toBe(406000n);
  expect(days[19].events[0]).toMatchObject({ label: "Tripod", delta: -12000n });
  expect(days.at(-1)?.balance).toBe(234000n);
});

function bill(date: string, amount: bigint): Transaction {
  return {
    date,
    amount,
    currency: "USD",
    label: "Rent",
    id: date,
    status: "planned",
    kind: "bill",
    source: "Test",
  };
}

test("Personal starts at the opening day and carries its exact balance into a later leap month", () => {
  const l = sample("Personal");
  l.opening = 9007199254740993n;
  l.transactions = [bill("2023-12-31", -2n), bill("2024-02-29", -4n)];
  const f = forecast(l, original(l));
  if (f.blocked) throw Error("blocked");
  const months = replayMonths(f.series, true);
  expect(months).toEqual([
    { year: 2023, month: 11 },
    { year: 2024, month: 1 },
  ]);
  const first = replayDays(f.series, months[0], true);
  expect(first).toHaveLength(1);
  expect(first[0]).toMatchObject({
    opening: l.opening,
    balance: l.opening - 2n,
  });
  const feb = replayDays(f.series, months[1], true);
  expect(feb).toHaveLength(29);
  expect(feb[0]).toMatchObject({
    day: dayNumber("2024-02-01"),
    opening: l.opening - 2n,
    events: [],
  });
  expect(feb[28].balance).toBe(l.opening - 6n);
});

test("an empty Personal ledger has no playback month", () => {
  const l = sample("Personal");
  l.opening = 500n;
  const f = forecast(l, original(l));
  if (f.blocked) throw Error("blocked");
  expect(replayMonths(f.series, true)).toEqual([]);
  expect(replayDays([], march, true)).toEqual([]);
});
