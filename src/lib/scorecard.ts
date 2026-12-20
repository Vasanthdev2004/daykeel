import { z } from "zod";
import { localDay } from "./agent-actions";
import { isCurrency } from "./currencies";
import { forecast } from "./forecast";
import { dateSchema, isoDay } from "./transactions";
import type { Decision, Workspace } from "./tools";

const note = z.string().trim().min(1).max(600);
const intention = z.object({
  rationale: note,
  expected: note,
  reviewDate: dateSchema,
});
const outcome = z.object({
  result: z.enum(["met", "missed"]),
  observed: note,
  reason: note,
  amount: z
    .bigint()
    .gt(-(10n ** 18n))
    .lt(10n ** 18n)
    .optional(),
});

// Keep the original currency and amounts even if the plan or ledger changes.
// The money fields use the same minor-unit keys as serializeStore/parseStore.
export const scorecardSchema = intention.extend({
  trackedOn: dateSchema,
  forecast: z.object({
    currency: z.string().refine(isCurrency),
    low: z.object({ amount: z.bigint(), date: dateSchema.optional() }),
    reserve: z.bigint().nonnegative(),
    closing: z.bigint(),
  }),
  outcome: outcome
    .extend({
      reviewedOn: dateSchema,
      reopened: z.literal(true).optional(),
    })
    .optional(),
});

export type DecisionScorecard = z.infer<typeof scorecardSchema>;
type Tracked = Decision & { scorecard: DecisionScorecard };
type Change =
  | ({ type: "track" | "edit" } & z.infer<typeof intention>)
  | ({ type: "review" } & z.infer<typeof outcome>)
  | { type: "reopen" | "remove" };

export function recordedOutcome(card: DecisionScorecard) {
  return card.outcome?.reopened ? undefined : card.outcome;
}

function isTracked(decision: Decision): decision is Tracked {
  return !!decision.scorecard;
}

export function scorecardSummary(workspace: Workspace, today = localDay()) {
  const due: Tracked[] = [];
  const upcoming: Tracked[] = [];
  const reviewed: Tracked[] = [];
  const untracked: Decision[] = [];
  let met = 0;
  for (const decision of workspace.tools) {
    if (!isTracked(decision)) {
      if (decision.id === workspace.active) untracked.unshift(decision);
      else untracked.push(decision);
      continue;
    }
    const { scorecard } = decision;
    const completed = recordedOutcome(scorecard);
    if (completed) {
      reviewed.push(decision);
      if (completed.result === "met") met++;
    } else if (scorecard.reviewDate <= today) due.push(decision);
    else upcoming.push(decision);
  }
  const byDate = (a: Tracked, b: Tracked) =>
    a.scorecard.reviewDate.localeCompare(b.scorecard.reviewDate);
  due.sort(byDate);
  upcoming.sort(byDate);
  reviewed.sort((a, b) =>
    b.scorecard.outcome!.reviewedOn.localeCompare(
      a.scorecard.outcome!.reviewedOn,
    ),
  );
  const next = due.at(0) ?? upcoming.at(0);
  return {
    tracked: due.length + upcoming.length + reviewed.length,
    due: due.length,
    upcoming: upcoming.length,
    reviewed: reviewed.length,
    met,
    missed: reviewed.length - met,
    successRate: reviewed.length
      ? Math.round((100 * met) / reviewed.length)
      : null,
    nextReview: next && {
      id: next.id,
      name: next.name,
      date: next.scorecard.reviewDate,
    },
    groups: { due, upcoming, reviewed, untracked },
  };
}

export function scorecardForecast(workspace: Workspace, decision: Decision) {
  const { ledger } = workspace;
  const result = forecast(ledger, decision.plan);
  if (result.blocked) return null;
  const { day, balance } = result.lowest;
  return {
    currency: ledger.accountCurrency,
    low: {
      amount: balance,
      date:
        ledger.space === "Personal"
          ? isoDay(day)
          : "2027-03-" + String(day).padStart(2, "0"),
    },
    reserve: ledger.reserve,
    closing: result.final,
  };
}

/** Reopening keeps the user's notes as a draft but removes their vote from
 * the success rate. Only an explicit review records an observed outcome. */
export function changeScorecard(
  workspace: Workspace,
  decision: Decision,
  change: Change,
  today = localDay(),
): Workspace | null {
  if (!workspace.tools.includes(decision)) return null;
  const previous = decision.scorecard;
  let scorecard: DecisionScorecard | undefined;
  switch (change.type) {
    case "track": {
      if (previous) return null;
      const parsed = scorecardSchema.safeParse({
        rationale: change.rationale,
        expected: change.expected,
        reviewDate: change.reviewDate,
        trackedOn: today,
        forecast: scorecardForecast(workspace, decision),
      });
      if (!parsed.success) return null;
      scorecard = parsed.data;
      break;
    }
    case "edit": {
      if (!previous || recordedOutcome(previous)) return null;
      const parsed = intention.safeParse(change);
      if (!parsed.success) return null;
      scorecard = { ...previous, ...parsed.data };
      break;
    }
    case "review": {
      if (!previous) return null;
      const parsed = outcome.safeParse(change);
      if (!parsed.success || !dateSchema.safeParse(today).success) return null;
      scorecard = {
        ...previous,
        outcome: { ...parsed.data, reviewedOn: today },
      };
      break;
    }
    case "reopen":
      if (!previous?.outcome || previous.outcome.reopened) return null;
      scorecard = {
        ...previous,
        outcome: { ...previous.outcome, reopened: true },
      };
      break;
    case "remove":
      if (!previous) return null;
      break;
  }
  return {
    ...workspace,
    tools: workspace.tools.map((t) =>
      t === decision ? { ...t, scorecard } : t,
    ),
  };
}
