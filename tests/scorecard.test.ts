import { describe, expect, test } from "vitest";
import { addAccount, selectAccount } from "../src/lib/accounts";
import { backupText, readBackup, shareSummary } from "../src/lib/library";
import {
  changeScorecard,
  recordedOutcome,
  scorecardSummary,
} from "../src/lib/scorecard";
import {
  duplicate,
  initial,
  parseStore,
  serializeStore,
  updateLedger,
  workspace,
} from "../src/lib/tools";
import {
  createWorkspace,
  selectWorkspace,
  workspaceId,
} from "../src/lib/workspaces";

const today = "2027-03-12";
const track = {
  type: "track" as const,
  rationale: "  Keep the booking  ",
  expected: "Protect the reserve",
  reviewDate: today,
};
const review = {
  type: "review" as const,
  result: "missed" as const,
  observed: "The balance dipped",
  reason: "The advance arrived late",
  amount: -30000n,
};
describe("Decision scorecard", () => {
  test("saves the real low, closing and reserve once without editing the plan or ledger", () => {
    const before = workspace("Studio");
    const late = before.tools[1];
    const tracked = changeScorecard(before, late, track, today)!;
    expect(tracked.active).toBe(before.active);
    expect(tracked.ledger).toBe(before.ledger);
    expect(tracked.tools[0]).toBe(before.tools[0]);
    expect(tracked.tools[1].plan).toBe(late.plan);
    expect(late.scorecard).toBeUndefined();
    const card = tracked.tools[1].scorecard!;
    expect(card).toMatchObject({
      trackedOn: today,
      rationale: "Keep the booking",
      forecast: {
        currency: "USD",
        low: { amount: -30000n, date: today },
        reserve: 80000n,
        closing: 300000n,
      },
    });
    const updated = updateLedger(tracked, { reserve: 100000n, renewal: true });
    const rescheduled = changeScorecard(
      updated,
      updated.tools[1],
      { ...track, type: "edit", reviewDate: "2027-04-01" },
      today,
    )!;
    expect(rescheduled.tools[1].scorecard?.forecast).toEqual(card.forecast);
    expect(scorecardSummary(rescheduled, today)).toMatchObject({
      due: 0,
      upcoming: 1,
      nextReview: { id: late.id, date: "2027-04-01" },
    });
    expect(
      changeScorecard(rescheduled, rescheduled.tools[1], track, today),
    ).toBeNull();
    const copy = duplicate(rescheduled, rescheduled.tools[1]);
    expect(copy.tools.at(-1)?.scorecard).toBeUndefined();
    expect(scorecardSummary(copy, today).tracked).toBe(1);
  });

  test("orders overdue and upcoming reviews, excluding unreviewed decisions from the rate", () => {
    let w = workspace("Studio");
    expect(scorecardSummary(w, today)).toMatchObject({
      tracked: 0,
      reviewed: 0,
      successRate: null,
    });
    for (const [i, reviewDate] of [
      today,
      "2027-03-09",
      "2027-03-13",
    ].entries()) {
      w = changeScorecard(w, w.tools[i], { ...track, reviewDate }, today)!;
    }
    const summary = scorecardSummary(w, today);
    expect(summary).toMatchObject({
      tracked: 3,
      due: 2,
      upcoming: 1,
      reviewed: 0,
      successRate: null,
      nextReview: { name: "Late payment", date: "2027-03-09" },
    });
    expect(summary.groups.due.map((d) => d.id)).toEqual(["timing", "purchase"]);
    w = changeScorecard(w, w.tools[1], review, today)!;
    expect(scorecardSummary(w, today)).toMatchObject({
      due: 1,
      reviewed: 1,
      met: 0,
      missed: 1,
      successRate: 0,
    });
    w = changeScorecard(
      w,
      w.tools[0],
      { ...review, result: "met", amount: 0n },
      today,
    )!;
    expect(scorecardSummary(w, today)).toMatchObject({
      tracked: 3,
      due: 0,
      reviewed: 2,
      met: 1,
      missed: 1,
      successRate: 50,
      nextReview: { date: "2027-03-13" },
    });
    w = changeScorecard(
      w,
      w.tools[1],
      {
        ...review,
        result: "met",
        observed: "Corrected statement",
        amount: 80000n,
      },
      today,
    )!;
    expect(scorecardSummary(w, today)).toMatchObject({
      reviewed: 2,
      met: 2,
      successRate: 100,
    });
    expect(scorecardSummary(w, "2027-03-13").due).toBe(1);
    expect(
      changeScorecard(w, w.tools[0], { ...track, type: "edit" }, today),
    ).toBeNull();
  });

  test("reopening preserves notes as a draft until a new review, then stop tracking clears them", () => {
    let w = workspace("Studio");
    w = changeScorecard(w, w.tools[0], track, today)!;
    w = changeScorecard(w, w.tools[0], review, today)!;
    w = changeScorecard(w, w.tools[0], { type: "reopen" }, today)!;
    const saved = parseStore(
      serializeStore({ ...initial(), Studio: w }),
    ).Studio;
    const reopened = saved.tools[0].scorecard!;
    expect(reopened.outcome).toMatchObject({
      reopened: true,
      observed: review.observed,
      amount: -30000n,
    });
    expect(recordedOutcome(reopened)).toBeUndefined();
    expect(scorecardSummary(saved, today)).toMatchObject({
      tracked: 1,
      reviewed: 0,
      successRate: null,
      due: 1,
    });
    expect(
      changeScorecard(saved, saved.tools[0], { type: "reopen" }, today),
    ).toBeNull();
    const final = changeScorecard(
      saved,
      saved.tools[0],
      { ...review, amount: undefined },
      "2027-03-13",
    )!;
    expect(recordedOutcome(final.tools[0].scorecard!)).toMatchObject({
      reviewedOn: "2027-03-13",
      result: "missed",
    });
    expect(recordedOutcome(final.tools[0].scorecard!)?.amount).toBeUndefined();
    const removed = changeScorecard(
      final,
      final.tools[0],
      { type: "remove" },
      today,
    )!;
    expect(removed.tools[0].scorecard).toBeUndefined();
    expect(removed.tools[0].name).toBe(final.tools[0].name);
    expect(scorecardSummary(removed, today).tracked).toBe(0);
  });

  test("retains exact minor units across backups, accounts and workspaces, omitting private review notes from shared summaries", () => {
    const personal = createWorkspace(initial(), {
      name: "Shop",
      currency: "JPY",
      opening: 180001n,
      reserve: 80000n,
    })!;
    const shop = workspaceId(personal);
    let w = personal.Personal;
    w = changeScorecard(w, w.tools[0], track, today)!;
    w = changeScorecard(w, w.tools[0], { ...review, amount: 179999n }, today)!;
    const current = { ...personal, Personal: w };
    expect(shareSummary(current, true)).not.toContain(review.reason);
    const second = addAccount(current, {
      name: "Savings",
      currency: "EUR",
      opening: 0n,
      reserve: 0n,
    })!;
    expect(scorecardSummary(second.Personal, today).tracked).toBe(0);
    expect(
      changeScorecard(second.Personal, w.tools[0], track, today),
    ).toBeNull();
    const parked = selectWorkspace(second, "Personal");
    expect(scorecardSummary(parked.Personal, today).tracked).toBe(0);
    const restored = readBackup(backupText(parked))!;
    const first = selectAccount(
      selectWorkspace(restored, shop),
      w.ledger.accountId!,
    );
    expect(first.Personal.tools[0].scorecard).toEqual(w.tools[0].scorecard);
    expect(first.Personal.tools[0].scorecard?.forecast).toMatchObject({
      currency: "JPY",
      low: { amount: 180001n },
    });
    expect(first.Personal.tools[0].scorecard?.outcome?.amount).toBe(179999n);
  });

  test("rejects missing exchange rates, invalid inputs and corrupt imported records", () => {
    const w = workspace("Personal");
    const blocked = updateLedger(w, {
      transactions: [
        {
          id: "eur",
          date: today,
          kind: "invoice",
          status: "planned",
          label: "Client",
          source: "manual",
          amount: 100n,
          currency: "EUR",
        },
      ],
    });
    expect(changeScorecard(blocked, blocked.tools[0], track, today)).toBeNull();
    expect(changeScorecard(w, w.tools[0], review, today)).toBeNull();
    for (const fields of [
      { reviewDate: "2027-02-29" },
      { rationale: " " },
      { expected: "x".repeat(601) },
    ]) {
      expect(
        changeScorecard(w, w.tools[0], { ...track, ...fields }, today),
      ).toBeNull();
    }
    const tracked = changeScorecard(w, w.tools[0], track, today)!;
    for (const fields of [
      { observed: " " },
      { reason: " " },
      { amount: 10n ** 18n },
    ]) {
      expect(
        changeScorecard(
          tracked,
          tracked.tools[0],
          { ...review, ...fields },
          today,
        ),
      ).toBeNull();
    }
    const data = { ...initial(), Personal: tracked };
    const damaged = serializeStore(data).replace(
      '"reviewDate":"2027-03-12"',
      '"reviewDate":"bad"',
    );
    expect(parseStore(damaged).Personal.tools[0].scorecard).toBeUndefined();
    expect(
      readBackup(
        backupText(data).replace(
          '"reviewDate":"2027-03-12"',
          '"reviewDate":"bad"',
        ),
      ),
    ).toBeNull();
  });
});
