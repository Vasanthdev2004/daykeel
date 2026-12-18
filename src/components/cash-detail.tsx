"use client";
import { type RefObject, useState } from "react";
import {
  ArrowRight,
  CircleCheck,
  CircleAlert,
  ChevronDown,
  X,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { money } from "@/lib/money";
import { sampleDraft } from "@/lib/drafts";
import { solve } from "@/lib/solver";
import { forecast, type Posting } from "@/lib/forecast";
import { spaces } from "@/lib/ledger";
import { advanceDay } from "@/lib/scenarios";
import { blocks } from "@/lib/layout-language";
import { Button } from "@/shell/components/ui/button";
import { Slider } from "@/shell/components/ui/slider";
import { SnapDrawer } from "@/shell/components/ui/snap-drawer";
import {
  Popover,
  PopoverPopup,
  PopoverTitle,
} from "@/shell/components/ui/popover";
import { FundingBar } from "@/visuals/charts/FundingBar";
import { AnimatedAmount } from "./animated-amount";
import { ClientRequest } from "./counteroffer";
import { useWork } from "./context";

const euro = (value: bigint) => money(value, "EUR");

// Follow the posting itself. The same day's later invoice may already have
// lifted the account above the reserve by the time the day closes.
function CashDetail({
  posting,
  close,
  phone,
}: {
  posting: Posting;
  close: () => void;
  phone: boolean;
}) {
  const { p, t, f, l, edit, update, preferences, begin, end, draftPaused } =
    useWork();
  const [draft, setDraft] = useState(false);
  const reduced = useReducedMotion();
  if (f.blocked) return null;
  const { day, id, label, balance, delta } = posting;
  const total = spaces[l.space].income;
  const max = p.cap ?? total;
  const solution = solve(l, p);
  const minimum = solution.reason === "split" ? solution.early : null;
  const original = forecast(l, { ...p, early: 0n });
  const advance = f.series.find((row) => row.id === "advance")?.delta ?? 0n;
  const held = !f.breach;
  const needsReview = t.seen !== l.revision;
  const lockedTerms =
    t.code.includes(blocks.counter) || t.code.includes(blocks.price);
  const eligible =
    !lockedTerms &&
    p.invoice > advanceDay &&
    day > advanceDay &&
    solution.reason !== "timing" &&
    solution.reason !== "safe";
  const gap = original.blocked ? 0n : original.gap;
  const canDraft = eligible && held && p.early > 0n && !draftPaused;
  const showDraft = canDraft && draft && !needsReview;
  const before = f.series.slice(0, f.series.indexOf(posting) + 1);
  const explain =
    day <= p.invoice && id !== "invoice" && id !== "opening" && delta < 0n
      ? label +
        " of " +
        money(-delta) +
        " is due " +
        (day === p.invoice
          ? "before the invoice clears that day."
          : "before the March " + p.invoice + " invoice arrives.")
      : id === "opening"
        ? "The opening balance is already below your reserve."
        : "This payment schedule puts your balance below the reserve.";
  const why = lockedTerms
    ? "Open payment terms to change the advance for this plan."
    : solution.reason === "timing"
      ? "A March 11 advance can’t cover this shortfall."
      : solution.reason === "insufficient"
        ? "Even the full invoice cannot protect every date."
        : solution.reason === "cap"
          ? "The client cap is " +
            euro(max) +
            ". An advance alone won’t protect every date."
          : null;
  const status = held ? "Reserve held" : money(f.gap) + " below reserve";
  function change(early: bigint) {
    setDraft(false);
    if (early !== p.early) edit({ early });
  }
  return (
    <div
      className="finance flex min-w-0 flex-col gap-3 px-5 pb-5 text-sm tabular-nums"
      data-slot="cash-detail"
    >
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-medium">
          March {day} <span className="text-muted-foreground">· {label}</span>
        </h3>
        <Button
          size="icon-sm"
          variant="ghost-muted"
          aria-label="Close cash details"
          onClick={close}
        >
          <X />
        </Button>
      </div>
      <div>
        <div
          role="status"
          aria-atomic="true"
          className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1"
        >
          <AnimatedAmount
            text={money(balance)}
            className="text-[1.75rem] leading-tight font-semibold tracking-tight"
          />
          <span
            className={
              "inline-flex items-center gap-1.5 text-xs font-medium " +
              (held ? "good" : "bad")
            }
          >
            {held ? (
              <CircleCheck className="size-4" />
            ) : (
              <CircleAlert className="size-4" />
            )}
            {status}
          </span>
        </div>
        <p className="mt-1.5 text-[13px] leading-5 text-muted-foreground">
          {held
            ? "Every payment clears with at least " +
              money(l.reserve) +
              " left."
            : explain}
        </p>
      </div>
      {eligible && max > 0n && !showDraft && (
        <div className="border-t border-border/70 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium">
              Advance by March {advanceDay}
            </span>
            <AnimatedAmount
              className="text-base font-medium"
              text={euro(p.early)}
            />
          </div>
          {/* Keep the slider endpoints clear of Android's edge Back gesture. */}
          <div
            data-base-ui-swipe-ignore=""
            className={phone ? "mx-3" : undefined}
          >
            <Slider
              label="Invoice advance"
              value={Number(p.early)}
              max={Number(max)}
              step={max % 5000n === 0n ? 5000 : 1}
              marker={
                minimum === null
                  ? undefined
                  : { value: Number(minimum), label: euro(minimum) + " min" }
              }
              goal
              format={(v) => euro(BigInt(v))}
              onDragStart={begin}
              onDragEnd={end}
              onChange={(v) => change(BigInt(v))}
            />
          </div>
          <div className="mt-2 flex flex-wrap justify-between gap-1 text-xs text-muted-foreground">
            <span>{money(advance)} early</span>
            <span>
              {euro(total - p.early)} due Mar {p.invoice}
            </span>
          </div>
        </div>
      )}
      {why && !held && (
        <p className="text-xs leading-5 text-muted-foreground">{why}</p>
      )}
      {showDraft ? (
        <motion.div
          initial={reduced ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16 }}
          className="[&>[data-slot=card]]:mb-0"
        >
          <ClientRequest
            compact
            key={String(p.early)}
            text={sampleDraft(
              total,
              p.early,
              total - p.early,
              p.invoice,
              preferences.draftLanguage,
            )}
          />
          <Button
            onClick={() => setDraft(false)}
            variant="outline"
            size="sm"
            className="mt-3 w-full"
          >
            Edit advance
          </Button>
        </motion.div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {lockedTerms ? (
            <Button
              size="sm"
              className="w-full"
              onClick={() => {
                close();
                edit({}, "split");
              }}
            >
              Review payment terms <ArrowRight />
            </Button>
          ) : canDraft ? (
            <Button
              className="w-full"
              onClick={() => {
                if (needsReview) update({ seen: l.revision });
                setDraft(true);
              }}
            >
              {needsReview
                ? "Review and draft message"
                : "Draft client message"}
              <ArrowRight />
            </Button>
          ) : eligible && minimum !== null ? (
            <Button className="w-full" onClick={() => change(minimum)}>
              Use {euro(minimum)} minimum <ArrowRight />
            </Button>
          ) : solution.reason === "cap" &&
            p.cap !== null &&
            p.invoice > advanceDay ? (
            <Button
              className="w-full"
              onClick={() => {
                close();
                edit({ early: p.cap! }, "counter");
              }}
            >
              Adjust purchase budget <ArrowRight />
            </Button>
          ) : null}
        </div>
      )}
      {phone && gap > 0n && eligible && (
        <div className="space-y-2 border-t border-border/70 pt-3">
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>Covered by advance</span>
            <span className="font-medium text-foreground">
              {money(advance > gap ? gap : advance)} of {money(gap)}
            </span>
          </div>
          <FundingBar
            label="Reserve shortfall covered by advance"
            funded={advance}
            required={gap}
          />
        </div>
      )}
      <details
        open={phone}
        className="group/details border-t border-border/70 pt-3"
      >
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-[13px] font-medium">
          Balance calculation{" "}
          <ChevronDown className="size-4 transition-transform group-open/details:rotate-180" />
        </summary>
        <dl className="mt-2 divide-y divide-border/50 text-[13px]">
          {before.map((row) => (
            <div
              key={row.id}
              className="flex items-center justify-between gap-3 py-2"
            >
              <dt className="text-muted-foreground">
                Mar {row.day} · {row.label}
              </dt>
              <dd className="font-medium">
                {row.id !== "opening" && row.delta > 0n ? "+" : ""}
                {money(row.delta)}
              </dd>
            </div>
          ))}
          <div className="flex justify-between gap-2 py-2">
            <dt>Balance after {label.toLowerCase()}</dt>
            <dd className="font-medium">{money(balance)}</dd>
          </div>
          <div className="flex justify-between gap-2 py-2">
            <dt>Reserve</dt>
            <dd className="font-medium">{money(l.reserve)}</dd>
          </div>
        </dl>
      </details>
    </div>
  );
}

export function CashDetailLayer({
  posting,
  open,
  close,
  anchor,
  restore,
  phone,
}: {
  posting?: Posting;
  open: boolean;
  close: () => void;
  anchor: RefObject<HTMLElement | null>;
  restore: () => HTMLElement | null;
  phone: boolean;
}) {
  const title = "Cash details";
  const body = posting && (
    <CashDetail
      key={posting.id}
      posting={posting}
      phone={phone}
      close={close}
    />
  );
  if (phone)
    return (
      <SnapDrawer
        open={open}
        onClose={close}
        title={title}
        finalFocus={restore}
      >
        {body}
      </SnapDrawer>
    );
  return (
    <Popover
      open={open}
      onOpenChange={(value) => {
        if (!value) close();
      }}
    >
      <PopoverPopup
        anchor={anchor}
        side="right"
        sideOffset={70}
        width="lg"
        padding="none"
        finalFocus={restore}
        className="max-h-[min(88dvh,36rem)] overflow-y-auto rounded-2xl bg-popover pt-3"
      >
        <PopoverTitle className="sr-only">{title}</PopoverTitle>
        {body}
      </PopoverPopup>
    </Popover>
  );
}
