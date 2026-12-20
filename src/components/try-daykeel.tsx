"use client";

import { createContext, useContext, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Braces,
  ChevronDown,
  RotateCcw,
  Undo2,
} from "lucide-react";
import { z } from "zod/v4";
import { createLibrary, defineComponent, Renderer } from "@/lib/openui";
import { formatAmount } from "@/lib/currencies";
import { sampleDraft } from "@/lib/drafts";
import { spaces } from "@/lib/ledger";
import {
  minimumAdvance,
  runTrial,
  startTrial,
  type Trial,
} from "@/lib/studio-trial";
import { Button } from "@/shell/components/ui/button";
import { Card } from "@/shell/components/ui/card";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@/shell/components/ui/collapsible";
import { Slider } from "@/shell/components/ui/slider";
import { OfferChart } from "@/shell/components/usage/UsageProviderChart";
import { Kpis } from "@/visuals/charts/Kpis";
import { AnimatedAmount } from "./animated-amount";
import { bind } from "./decision-block";
import TryFeedback from "./try-feedback";

const usd = (n: bigint) => formatAmount(n, "USD");
const eur = (n: bigint) => formatAmount(n, "EUR");
const yen = (n: bigint) => formatAmount(n, "JPY");
const day = (n: number) => "Mar " + n;
type Answer = ReturnType<typeof runTrial>;
const Sample = createContext<
  | (Answer & {
      trial: Trial;
      change: (trial: Trial) => void;
    })
  | null
>(null);

function Verdict() {
  const { rent, reserve, result, plan } = useContext(Sample)!;
  const message =
    rent.balance < 0n
      ? "You’re " +
        usd(-rent.balance) +
        " short. " +
        (plan.invoice === rent.day
          ? "Rent posts before the invoice on the same day."
          : "Rent comes out before the client pays.")
      : result.breach
        ? "Rent clears, but you’re " +
          usd(result.gap) +
          " below your " +
          usd(reserve) +
          " reserve."
        : rent.balance === reserve
          ? "Rent clears with exactly " + usd(reserve) + " left in reserve."
          : "Rent clears and your " + usd(reserve) + " reserve holds.";
  return (
    <div data-trial-verdict="">
      <Kpis
        className="[&_dd]:text-xl [&_dd]:font-semibold [&_dd]:tracking-tight sm:[&_dd]:text-2xl"
        items={[
          {
            label: "After rent · Mar 12",
            value: <AnimatedAmount text={usd(rent.balance)} />,
            tone: result.breach ? "bad" : "good",
          },
          {
            label: "Month end · Mar 31",
            value: <AnimatedAmount text={usd(result.final)} />,
          },
        ]}
      />
      <p className="mt-3 text-sm" role="status">
        {message}
      </p>
    </div>
  );
}

function CashTimeline() {
  const { trial, result, rent, reserve, plan, change } = useContext(Sample)!;
  return (
    <div className="@container min-w-0">
      <OfferChart
        rows={result.series}
        limitRows={result.series}
        original={result.series}
        reserve={reserve}
        low={rent}
        calendar={false}
        renewal={false}
        accountCurrency="USD"
      />
      {trial.view === "purchase" && (
        <div className="mt-5 border-t pt-4">
          <div className="flex justify-between font-medium">
            <span>Client pays</span>
            <span className="tabular-nums">{day(plan.invoice)}</span>
          </div>
          <Slider
            label="Client payment day"
            min={5}
            max={19}
            value={plan.invoice}
            marker={{ value: 12, label: "Rent · Mar 12" }}
            format={day}
            onChange={(invoice) => change({ view: "purchase", invoice })}
          />
          <div className="mt-4 flex flex-wrap gap-2">
            {result.breach ? (
              <Button
                onClick={() =>
                  change({
                    view: "split",
                    invoice: plan.invoice,
                    early: minimumAdvance,
                  })
                }
              >
                How much do I need early? <ArrowRight />
              </Button>
            ) : (
              <Button onClick={() => change({ view: "purchase", invoice: 19 })}>
                Move payment to Mar 19 <ArrowRight />
              </Button>
            )}
            {plan.invoice !== 5 && (
              <Button variant="outline" onClick={() => change(startTrial)}>
                Back to Mar 5
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Split() {
  const { trial, plan, change } = useContext(Sample)!;
  if (trial.view !== "split") return null;
  const set = (early: bigint) => change({ ...trial, early });
  return (
    <div className="border-t pt-4">
      <div className="flex flex-wrap justify-between gap-x-4 font-medium">
        <span>Advance by Mar 11</span>
        <span className="tabular-nums">{eur(plan.early)}</span>
      </div>
      <Slider
        label="Client advance in euros"
        max={Number(minimumAdvance / 100n)}
        value={Number(plan.early / 100n)}
        format={(n) => eur(BigInt(n) * 100n)}
        onChange={(amount) => set(BigInt(amount) * 100n)}
      />
      <p className="mt-3 text-sm text-muted-foreground">
        The {yen(plan.price)} camera needs {eur(minimumAdvance)} early. The
        remaining {eur(spaces.Studio.income - plan.early)} arrives on{" "}
        {day(plan.invoice)}.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        {plan.early === minimumAdvance ? (
          <Button onClick={() => set(90000n)}>
            Client can only pay €900 <ArrowRight />
          </Button>
        ) : (
          <>
            <Button
              onClick={() => change({ ...trial, view: "counter", more: false })}
            >
              Find a cheaper camera <ArrowRight />
            </Button>
            <Button variant="outline" onClick={() => set(minimumAdvance)}>
              Use {eur(minimumAdvance)}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

function Draft() {
  const { result, plan } = useContext(Sample)!;
  if (result.breach || !plan.early) return null;
  const total = spaces.Studio.income;
  return (
    <Collapsible>
      <CollapsibleTrigger render={<Button variant="outline" size="sm-touch" />}>
        Preview client request <ChevronDown />
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <p className="mt-3 border-s-2 ps-3 text-muted-foreground">
          {sampleDraft(
            total,
            plan.early,
            total - plan.early,
            plan.invoice,
            "en",
          )}
        </p>
      </CollapsiblePanel>
    </Collapsible>
  );
}

function Counter() {
  const { trial, plan, change } = useContext(Sample)!;
  if (trial.view !== "counter") return null;
  return (
    <div className="space-y-3 border-t pt-4">
      <div>
        <p className="text-xs text-muted-foreground">
          {trial.more
            ? "Testing one yen over the limit"
            : "Maximum camera price"}{" "}
          · Mar 8
        </p>
        <p className="my-1 text-2xl font-semibold tracking-tight tabular-nums">
          <AnimatedAmount text={yen(plan.price)} />
          <s className="ms-3 text-base font-normal text-muted-foreground">
            {yen(spaces.Studio.price)}
          </s>
        </p>
        <p className="text-sm text-muted-foreground">
          {plan.early > 0n
            ? eur(plan.early) + " by Mar 11 and "
            : "No advance. "}
          {eur(spaces.Studio.income - plan.early)} on {day(plan.invoice)}.
        </p>
      </div>
      <div className="flex flex-wrap items-start gap-2">
        <Button onClick={() => change({ ...trial, more: !trial.more })}>
          {trial.more ? (
            <>
              <Undo2 /> Undo ¥1
            </>
          ) : (
            <>
              Try ¥1 more <ArrowRight />
            </>
          )}
        </Button>
        <Draft />
      </div>
    </div>
  );
}

const parts = [
  bind("verdict", Verdict),
  bind("chart", CashTimeline),
  bind("split", Split),
  bind("draft", Draft),
  bind("counter", Counter),
];
const decision = defineComponent({
  name: "Decision",
  description: "Studio sample decision",
  props: z.object({ items: z.array(z.union(parts.map((part) => part.ref))) }),
  component: ({ props, renderNode }) => (
    <div className="space-y-4">{renderNode(props.items)}</div>
  ),
});
const library = createLibrary({
  root: "Decision",
  components: [decision, ...parts],
});
const questions = {
  purchase: "Will I make rent if my client pays late?",
  split: "How much should I ask for upfront?",
  counter: "What can I spend on the camera?",
};
const layouts = {
  purchase: "Cash timeline",
  split: "Invoice split",
  counter: "Counteroffer",
};

export function StudioTrial({ onKeep }: { onKeep?: (answer: Answer) => void }) {
  const [trial, setTrial] = useState<Trial>(startTrial);
  const heading = useRef<HTMLHeadingElement>(null);
  const answer = useMemo(() => runTrial(trial), [trial]);
  const { view, invoice } = trial;
  function change(next: Trial) {
    setTrial(next);
    if (next.view !== view) {
      requestAnimationFrame(() => {
        heading.current?.focus({ preventScroll: true });
        heading.current?.scrollIntoView({ block: "nearest" });
      });
    }
  }
  return (
    <div
      className="finance space-y-4 max-sm:[&_button]:min-h-11 max-sm:[&_button]:whitespace-normal"
      data-trial={view}
    >
      <div>
        <h2
          ref={heading}
          tabIndex={-1}
          className="text-balance text-2xl leading-tight font-semibold tracking-tight outline-none sm:text-3xl"
        >
          {questions[view]}
        </h2>
        <p className="mt-2 text-sm text-muted-foreground sm:text-[15px]">
          {view === "purchase"
            ? "You have $2,500 and need a ¥180,000 camera for a Mar 8 shoot. Rent is $1,600. A client owes you €3,000."
            : "Keep the Mar 8 shoot and protect $800 after rent. Your client pays on " +
              day(invoice) +
              "."}
        </p>
      </div>
      <Card
        title={layouts[view]}
        badge="OpenUI"
        actions={
          view !== "purchase" && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                change(
                  trial.view === "counter"
                    ? { view: "split", invoice, early: trial.early }
                    : { view: "purchase", invoice },
                )
              }
            >
              <ArrowLeft /> Back
            </Button>
          )
        }
      >
        <Sample.Provider value={{ trial, ...answer, change }}>
          <Renderer
            library={library}
            response={answer.code}
            isStreaming={false}
          />
        </Sample.Provider>
      </Card>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="text-xs text-muted-foreground">
          Sample rates · €1 = $1.10 · $1 = ¥150
        </p>
        {view !== "purchase" && (
          <Button
            size="sm-touch"
            variant="ghost"
            onClick={() => change(startTrial)}
          >
            <RotateCcw /> Start over
          </Button>
        )}
      </div>
      <Collapsible>
        <CollapsibleTrigger render={<Button variant="ghost" size="sm-touch" />}>
          <Braces /> View sample OpenUI layout <ChevronDown />
        </CollapsibleTrigger>
        <CollapsiblePanel>
          <p className="my-2 text-muted-foreground">
            This sample runs preset OpenUI layouts. In a connected plan, the
            model chooses the controls as it answers. Daykeel calculates every
            amount locally.
          </p>
          <pre className="overflow-x-auto rounded-lg bg-muted p-3 text-xs">
            {answer.code}
          </pre>
        </CollapsiblePanel>
      </Collapsible>
      {onKeep && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          <span className="text-xs text-muted-foreground">
            Explore the full plan or ask a follow-up.
          </span>
          <Button variant="outline" onClick={() => onKeep(answer)}>
            Save a copy in Studio <ArrowRight />
          </Button>
        </div>
      )}
    </div>
  );
}

export default function TryDaykeel() {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 pt-6 pb-12 sm:px-6 sm:pt-10">
      <h1 className="mb-3 text-sm font-medium text-muted-foreground">
        Studio sample · March 2027
      </h1>
      <StudioTrial />
      <div className="mt-5 border-t pt-4">
        <TryFeedback />
      </div>
    </main>
  );
}
