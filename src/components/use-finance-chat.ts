import { useState } from "react";
import {
  consult,
  loadChat,
  saveChat,
  prepareTurn,
  rerunTools,
  runTools,
  numericSummary,
  type AgentTurn,
} from "@/lib/agent";
import { localDay } from "@/lib/agent-actions";
import type { AgentPlan } from "@/lib/agent-protocol";
import { queryFinance } from "@/lib/agent-queries";
import { extraSpendingRequest } from "@/lib/instructions";
import type { Store, Decision } from "@/lib/tools";
import type { Selection } from "@/lib/providers";
import type { Notice } from "./context";

type Chat = {
  scope: string;
  turns: AgentTurn[];
  source?: Store;
  access?: Selection;
};
export type DraftReply = { question: string; text: string; analysis: boolean };

export function useFinanceChat(
  scope: string,
  paired: boolean,
  book: Store,
  t: Decision,
  notify: (message: Notice) => void,
  selection: Selection,
) {
  const [session, setSession] = useState<Chat>();
  const chat = session?.scope === scope ? session : undefined;
  const [draft, preview] = useState<DraftReply>();
  const turns = chat?.turns ?? [];
  const ledger = book[book.current].ledger;
  const latest = turns.at(-1);
  const current = !!chat && chat.source === book && latest?.day === localDay();
  const auto =
    chat?.access?.model === selection.model &&
    chat?.access?.provider === selection.provider;
  function access(value: boolean) {
    setSession(
      (prev) => prev && { ...prev, access: value ? selection : undefined },
    );
  }

  function savedTurns() {
    let turns: AgentTurn[] = [];
    if (!paired)
      try {
        turns = loadChat(scope);
      } catch {
        notify(
          "This device couldn’t load the conversation. Your ledger is unchanged.",
        );
      }
    return turns;
  }
  function open() {
    if (!chat) setSession({ scope, turns: savedTurns() });
  }
  function persist(next: AgentTurn[], source?: Store) {
    const turns = next.slice(-24);
    setSession({
      scope,
      turns,
      source,
      access: turns.length ? chat?.access : undefined,
    });
    if (!paired)
      try {
        saveChat(scope, turns);
      } catch {
        notify(
          "Couldn’t save this conversation. It’s only available during this session.",
        );
      }
  }
  function resolve(note: string, approved: boolean) {
    if (!latest || !current || latest.outcome) return;
    persist([
      ...turns.slice(0, -1),
      { ...latest, note, outcome: approved ? "approved" : "rejected" },
    ]);
  }
  // A locally suggested next step records its receipt on the answer. After a
  // rejection the plan is unchanged, so the answer stays current.
  function settle(note: string, approved: boolean) {
    if (!latest || !current || latest.plan.action) return;
    persist(
      [
        ...turns.slice(0, -1),
        { ...latest, note, outcome: approved ? "approved" : "rejected" },
      ],
      approved ? undefined : book,
    );
  }
  async function ask(question: string, signal: AbortSignal, excerpt?: string) {
    if (excerpt && (!latest || !current || latest.question !== question))
      return;
    const prior = chat ? turns : savedTurns();
    const input = prepareTurn(
      selection,
      book.current === "Personal",
      question,
      prior,
      excerpt,
    );
    if (!current && input.history.length) delete input.history.at(-1)!.clarify;
    const show = (text: string) => {
      if (!signal.aborted) preview({ question, text, analysis: !!excerpt });
    };
    show("");
    // The model's purchase budget replaces a purchase. A dated, additional
    // debit is a separate local calculation, including on a day with no rows.
    const spending = excerpt
      ? undefined
      : extraSpendingRequest(
          question,
          input.personal ? input.today : "2027-03-01",
          prior.at(-1),
        );
    const date = spending?.date;
    const reply: { plan: AgentPlan; text: string } =
      date === undefined
        ? await consult(input, signal, show)
        : date === null
          ? {
              plan: { tools: [], clarify: true },
              text: "Which single date should I check for extra spending?",
            }
          : {
              plan: { tools: ["budget"] },
              text: "I kept your planned purchases and bills in the forecast.",
            };
    signal.throwIfAborted();
    if (excerpt && latest) {
      persist(
        [...turns.slice(0, -1), { ...latest, analysis: reply.text }],
        book,
      );
      return;
    }
    const results = runTools(
      book,
      t.plan,
      reply.plan,
      date ?? undefined,
      spending?.currency,
    );
    let analysis: string | undefined;
    if (auto && !date && !reply.plan.action && reply.plan.tools.length) {
      const totals = queryFinance(ledger, t.plan, "cashflow", reply.plan.month);
      const summary = totals.facts.some((f) => f.label === "Net change")
        ? numericSummary([totals])
        : "";
      if (summary) {
        show("Interpreting the local totals…");
        try {
          const result = await consult(
            prepareTurn(selection, input.personal, question, [], summary),
            signal,
            show,
          );
          analysis = result.text;
        } catch {
          signal.throwIfAborted();
          notify(
            "The model couldn’t explain these totals. The local results are available.",
          );
        }
      }
    }
    signal.throwIfAborted();
    const previous = prior.map((item) =>
      item.plan.action && !item.outcome
        ? { ...item, outcome: "expired" as const }
        : item,
    );
    persist(
      [
        ...previous,
        {
          id: crypto.randomUUID(),
          question,
          day: input.today,
          revision: ledger.revision,
          ...reply,
          extraSpendDate: date,
          extraSpendCurrency: spending?.currency,
          ...(reply.plan.continuation && (!current || !latest?.plan.clarify)
            ? { outcome: "expired" as const }
            : {}),
          results,
          analysis,
        },
      ],
      book,
    );
  }
  // A month the model picked can be empty, such as the current month for a
  // ledger dated elsewhere. Rerun the same local reads across all months.
  function widen() {
    if (!latest || !current || !latest.plan.month) return;
    const results = runTools(book, t.plan, {
      ...latest.plan,
      month: undefined,
    });
    persist([...turns.slice(0, -1), { ...latest, results, wide: true }], book);
  }
  // Rerun an answer's local reads on the current plan. A proposal from the
  // model is not revived: it was checked against the plan it was made for.
  function refresh(id: string) {
    const index = turns.findIndex((item) => item.id === id);
    const item = turns[index];
    if (!item?.results.length) return;
    const next = [...turns];
    next[index] = {
      ...item,
      results: rerunTools(book, t.plan, item),
      revision: ledger.revision,
      ...(item.plan.action && !item.outcome
        ? { outcome: "expired" as const }
        : {}),
    };
    persist(next, index === turns.length - 1 ? book : chat?.source);
  }
  const suggested = () => {
    if (!chat) return [];
    const next = latest?.results.flatMap((item) => item.suggestions) ?? [];
    return next.length
      ? [...new Set(next)].slice(0, 3)
      : queryFinance(ledger, t.plan, "overview", undefined, book).suggestions;
  };
  return {
    active: !!chat,
    turns,
    latest,
    current,
    draft,
    open,
    ask,
    resolve,
    settle,
    widen,
    refresh,
    suggested,
    auto,
    access,
    close: () => setSession(undefined),
    stop: () => preview(undefined),
    clear: () => persist([]),
  };
}
