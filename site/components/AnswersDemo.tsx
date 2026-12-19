"use client";

// The #answers frame: a live Ask Daykeel answer in the Late payment plan (Studio sample, fictional March
// 2027 data from the app's README). Its next step "Buy on Mar 20 instead" opens the same proposal card the
// app shows; Approve change moves the plan's lowest balance from -$300 to $900, Reject leaves it alone and
// Undo puts it back. Figures roll with NumberFlow (MIT, (c) 2024 Maxwell Barvian) only on a click.
// The server-rendered state is the finished picture: the request asked and its card open at $900.
import NumberFlow from "@number-flow/react";
import { useEffect, useState } from "react";
import { PromptSuggestion } from "./prompt-kit/PromptSuggestion";
import { Calendar, Chat, Plan, Shield } from "./glyphs";

type Phase = "idle" | "proposed" | "approved";

const usd = { style: "currency", currency: "USD", maximumFractionDigits: 0 } as const;
// the kit's --m-ease-enter and a 500ms click swap (motion.md): no overshoot
const timing = { duration: 500, easing: "cubic-bezier(.22,1,.36,1)" };

const LOW_NOW = -300;
const LOW_AFTER = 900;

export default function AnswersDemo() {
  const [phase, setPhase] = useState<Phase>("proposed");
  // the proposal's low starts where the plan is and rolls to the result once the card is drawn
  const [proposalLow, setProposalLow] = useState(LOW_AFTER);
  const [status, setStatus] = useState("");

  useEffect(() => {
    if (phase !== "proposed" || proposalLow === LOW_AFTER) return;
    const id = requestAnimationFrame(() => setProposalLow(LOW_AFTER));
    return () => cancelAnimationFrame(id);
  }, [phase, proposalLow]);

  const planLow = phase === "approved" ? LOW_AFTER : LOW_NOW;

  const ask = () => {
    setProposalLow(LOW_NOW);
    setPhase("proposed");
    setStatus("Proposal: buying on March 20 makes the projected low $900 on March 12.");
  };
  const approve = () => {
    setPhase("approved");
    setStatus("Change approved. Lowest balance $900 on March 12.");
  };
  const reject = () => {
    setPhase("idle");
    setStatus("Proposal rejected. Lowest balance stays -$300 on March 12.");
  };
  const undo = () => {
    setPhase("idle");
    setStatus("Change undone. Lowest balance -$300 on March 12.");
  };

  return (
    <div className="ui ui-answer dk dk-ask" role="group" aria-label="Ask Daykeel answer in the Late payment plan">
      <div className="dk-ask__head">
        <span className="dk-muted">Studio sample</span>
        <span className="dk-ask__tab is-on">
          <Chat /> Ask Daykeel
        </span>
        <span className="dk-ask__tab">
          <Calendar /> Reviews
        </span>
      </div>

      <div className="dk-ask__body">
        <div className="dk-plan">
          <p className="dk-plan__title">Your current plan</p>
          <dl className="dk-plan__row">
            <div>
              <dt>Projected close</dt>
              <dd>$3,000</dd>
            </div>
            <div className={planLow < 0 ? "is-short" : "is-ok"}>
              <dt>Lowest balance</dt>
              <dd>
                <NumberFlow value={planLow} format={usd} transformTiming={timing} spinTiming={timing} />
                <small>Mar 12</small>
              </dd>
            </div>
            <div>
              <dt>Reserve</dt>
              <dd>$800</dd>
            </div>
          </dl>
        </div>

        <p className="dk-caption">The balance first falls below reserve on 2027-03-12. The largest gap is $1,100.</p>

        <div className="dk-chips">
          {phase === "approved" ? (
            <PromptSuggestion onClick={undo} icon={<Plan />}>
              Undo
            </PromptSuggestion>
          ) : (
            <PromptSuggestion onClick={ask} icon={<Calendar />} aria-pressed={phase === "proposed"}>
              Buy on Mar 20 instead
            </PromptSuggestion>
          )}
          <PromptSuggestion
            className="pk-suggestion--still"
            aria-disabled="true"
            title="In the app this copies the decision and asks the layout model for a full plan screen"
            icon={<Plan />}
          >
            Open as a plan
          </PromptSuggestion>
          <PromptSuggestion
            className="pk-suggestion--still"
            aria-disabled="true"
            title="In the app this shows an excerpt of the results you can share once"
            icon={<Chat />}
          >
            Explain results
          </PromptSuggestion>
        </div>

        {phase === "proposed" && (
          <>
            <div className="dk-q dk-q--small">Buy on Mar 20 instead</div>
            <div className="dk-prop">
              <p className="dk-prop__kind">
                <Shield /> Simulation · <b>Test purchase budget</b>
              </p>
              <p className="dk-prop__what">¥180,000 on 2027-03-20 · replaces the ¥180,000 purchase in this plan.</p>
              <p className="dk-prop__scope">Studio · USD · Changes this plan only.</p>
              <dl className="dk-prop__figs">
                <div className={proposalLow < 0 ? "is-short" : "is-ok"}>
                  <dt>Projected low</dt>
                  <dd>
                    <NumberFlow value={proposalLow} format={usd} transformTiming={timing} spinTiming={timing} />
                    <small>Mar 12</small>
                  </dd>
                </div>
                <div>
                  <dt>Closing balance</dt>
                  <dd>$3,000</dd>
                </div>
              </dl>
              <div className="dk-prop__acts">
                <button type="button" className="dk-btn" onClick={reject}>
                  Reject
                </button>
                <button type="button" className="dk-btn dk-btn--primary" onClick={approve}>
                  Approve change
                </button>
              </div>
            </div>
          </>
        )}
        <p className="sr-only" aria-live="polite">
          {status}
        </p>
      </div>
    </div>
  );
}
