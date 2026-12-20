/* Offer scale and stats adapted from Thesys packages/libraries/dashboard/src/components/
 * metrics/{Goal,Stat,Kpis} @ ddaec48. Plan, action and copy controls adapted from
 * apps/web/src/components/chat/ProposedPlanCard.tsx @ 0cf50e1.
 * MIT, see LICENSE.visuals and LICENSE.shell. */
"use client";

import {
  ArrowRight,
  ArrowUpRight,
  ChartNoAxesCombined,
  Check,
  Copy,
  LockKeyhole,
  Undo2,
  History,
} from "lucide-react";
import { useState } from "react";

// A draft that appears after the user changes the plan comes into view, as
// a phone's tab bar can leave it just below the fold. A draft that is there
// when the decision opens leaves the scroll alone.
function reveal(el: HTMLElement | null) {
  const active = document.activeElement;
  if (!el || !active || active === document.body) return;
  if (el.closest("article")?.contains(active))
    el.scrollIntoView({ block: "nearest" });
}
import { blocks } from "@/lib/layout-language";
import { ComposerBanner } from "@/shell/components/chat/ComposerBanner";
import { ActionButton } from "@/shell/components/ui/action-button";
import { OfferChart } from "@/shell/components/usage/UsageProviderChart";
import { Badge } from "@/shell/components/ui/badge";
import { Button, InlineButton } from "@/shell/components/ui/button";
import { Card } from "@/shell/components/ui/card";
import { Input as PriceField } from "@/shell/components/ui/input";
import {
  Popover,
  PopoverPopup,
  PopoverTitle,
  PopoverTrigger,
} from "@/shell/components/ui/popover";
import { Slider } from "@/shell/components/ui/slider";
import { solveAdvance } from "@/lib/advance";
import {
  amountText,
  formatAmount,
  minorDigits,
  parseAmount,
} from "@/lib/currencies";
import { personalDraft, sampleDraft } from "@/lib/drafts";
import { spaces } from "@/lib/ledger";
import { advanceDay, clientLimit } from "@/lib/scenarios";
import { RenewalTests } from "./payment-terms";
import { offerLimit, solve } from "@/lib/solver";
import { dateLabel, dayNumber, firstDate, receipt } from "@/lib/transactions";
import { AnimatedAmount } from "./animated-amount";
import { Input, useWork } from "./context";

const yen = (n: bigint) => formatAmount(n, "JPY");
const euro = (n: bigint) => formatAmount(n, "EUR");

export function OfferGap({ amount }: { amount: bigint }) {
  const { l, p } = useWork();
  const need = solve(l, { ...p, cap: null });
  if (need.reason !== "split")
    return <p>This payment cannot protect every date.</p>;
  const scale = amount > need.early ? amount : need.early;
  const within = Number(amount) / Number(scale);
  return (
    <div className="mb-4 space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-1 tabular-nums">
        <span>
          Client offers <strong>{euro(amount)}</strong>
        </span>
        <span className="muted">
          You need <strong>{euro(need.early)}</strong>
        </span>
      </div>
      <div aria-hidden className="relative flex h-1.5 rounded-full bg-muted">
        <div
          className="h-full rounded-l-full bg-primary"
          style={{ width: within * 100 + "%" }}
        />
        <div
          className="h-full flex-1 rounded-r-full"
          style={{
            background:
              "repeating-linear-gradient(-55deg, transparent 0 2px, var(--red) 2px 4px)",
          }}
        />
        <span className="absolute -inset-y-[3px] right-0 w-0.5 rounded-sm bg-foreground" />
      </div>
      <div className="text-xs text-muted-foreground">
        <span className="bad">{euro(need.early - amount)} short</span> for the{" "}
        {yen(p.price)} {spaces[l.space].item.toLowerCase()}. The purchase date
        stays fixed.
      </div>
    </div>
  );
}

export function ClientRequest({
  text,
  compact = false,
}: {
  text: string;
  compact?: boolean;
}) {
  const { notify, draftPaused } = useWork();
  const [copied, setCopied] = useState(false);
  if (draftPaused) return null;
  return (
    <Card
      title={
        compact ? (
          <>
            Client draft{" "}
            <span className="ml-1 text-xs font-normal text-muted-foreground">
              · Not sent
            </span>
          </>
        ) : (
          "Client draft"
        )
      }
      className={
        compact ? "py-3 sm:py-3 [&>[data-slot=card-content]]:mt-1" : undefined
      }
      actions={
        <Button
          variant="ghost-muted"
          size="sm"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text);
              setCopied(true);
            } catch {
              notify("Select the draft and copy it manually.");
            }
          }}
        >
          {copied ? (
            <>
              <Check /> Copied
            </>
          ) : (
            <>
              <Copy /> Copy draft
            </>
          )}
        </Button>
      }
    >
      <p className="draft scroll-mb-1.5 text-sm" ref={reveal}>
        {text}
      </p>
      {!compact && (
        <small className="mt-2">
          Only payment terms are included. Nothing has been sent.
        </small>
      )}
    </Card>
  );
}

function TestPrice({
  price,
  limit,
  currency,
  onApply,
  reference,
}: {
  price: bigint;
  reference: bigint;
  limit: bigint;
  currency: string;
  onApply: (value: bigint) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const value = parseAmount(draft.trim(), currency);
  const valid = value !== null && value >= 0n;
  const distance = valid ? value - limit : 0n;
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setDraft(amountText(price, currency));
        setOpen(next);
      }}
    >
      <PopoverTrigger render={<Button variant="outline" size="sm" />}>
        Check a price
      </PopoverTrigger>
      <PopoverPopup width="sm" side="top" touchBackdrop>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (valid) {
              onApply(value);
              setOpen(false);
            }
          }}
        >
          <PopoverTitle>Purchase price · {currency}</PopoverTitle>
          <PriceField
            aria-label="Price to test"
            inputMode={minorDigits(currency) ? "decimal" : "numeric"}
            value={draft}
            onValueChange={setDraft}
            onFocus={(event) => event.target.select()}
          />
          <div role="status" className="text-xs text-muted-foreground">
            {!valid
              ? "Enter a nonnegative price."
              : distance === 0n
                ? "Exactly at the limit."
                : formatAmount(distance > 0n ? distance : -distance, currency) +
                  (distance > 0n ? " over the limit." : " below the limit.")}
          </div>
          <Button className="w-full" type="submit" size="sm" disabled={!valid}>
            Apply price
          </Button>
          {price !== reference && (
            <Button
              className="w-full"
              type="button"
              variant="ghost-muted"
              size="sm"
              onClick={() => {
                onApply(reference);
                setOpen(false);
              }}
            >
              Restore {formatAmount(reference, currency)}
            </Button>
          )}
        </form>
      </PopoverPopup>
    </Popover>
  );
}

export function Counteroffer() {
  const { l, t, p, f, edit, update, begin, end, preferences } = useWork();
  const [tested, setTested] = useState<bigint | null>(null);
  const personal = p.personal;
  const source = spaces[l.space];
  const payment = personal?.paymentId
    ? receipt(l.transactions, personal.paymentId)
    : undefined;
  const reference = p.offerBase?.price ?? p.price;
  const min = personal ? solveAdvance(l, { ...p, price: reference }) : null;
  const earlyDate = personal?.advance?.date ?? p.offerBase?.date ?? min?.date;
  const due = personal?.payOn ?? payment?.date;
  const leave = personal?.planning?.leave;
  const paused =
    payment &&
    leave &&
    payment.date >= leave.start &&
    payment.date <= leave.end;
  const unsupported = personal
    ? !payment || !earlyDate || !due || earlyDate >= due || paused
    : p.invoice <= advanceDay;
  if (unsupported)
    return (
      <Card className="verdict" title="Counteroffer">
        <div className="mb-3 text-sm text-muted-foreground">
          {personal
            ? "Choose an eligible payment and try an advance before comparing budgets."
            : "The invoice already arrives by March 11. Choose a later date to try an advance."}
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => edit({}, personal ? "collection" : "split")}
        >
          Review payment timing
        </Button>
      </Card>
    );

  const offer = personal ? (personal.advance?.amount ?? 0n) : p.early;
  const currency = payment?.currency ?? "EUR";
  const total = payment?.amount ?? source.income;
  const limit = payment ? clientLimit(p, payment) : null;
  const ceiling = limit ?? total;
  const native = (v: bigint) => formatAmount(v, currency);
  const account = (v: bigint) => formatAmount(v, l.accountCurrency);
  const cost = personal ? account : yen;
  const by = earlyDate
    ? dateLabel(dayNumber(earlyDate))
    : "March " + advanceDay;
  const item = source.item;
  const when = personal
    ? dateLabel(dayNumber(personal.spendOn ?? firstDate(l.transactions)))
    : "March " + p.purchase;
  const day = (d: number) => (personal ? dateLabel(d, true) : "March " + d);
  const original = personal
    ? null
    : solve(l, { ...p, price: reference, cap: null });
  const needed =
    original?.reason === "split"
      ? original.early
      : min?.date === earlyDate
        ? min?.amount
        : undefined;
  const bound = offerLimit(l, p);
  const verified = bound.kind === "limit" ? bound : null;
  const applied = verified && p.price === verified.price;
  const testing =
    t.seen === l.revision &&
    verified &&
    tested === p.price &&
    p.price === verified.price + 1n;
  const stale = t.seen !== l.revision;
  const unit = cost(1n);
  const historical =
    earlyDate && earlyDate < new Date().toISOString().slice(0, 10);
  const request =
    verified &&
    offer <= ceiling &&
    !stale &&
    !historical &&
    !f.blocked &&
    !f.breach &&
    offer > 0n &&
    f.series.some((row) => row.id === "advance" && row.amount === offer)
      ? personal || offer === total
        ? personalDraft(
            currency,
            offer,
            total - offer,
            earlyDate ?? "2027-03-11",
            due ?? "2027-03-" + p.invoice,
            preferences.draftLanguage,
          )
        : sampleDraft(
            total,
            offer,
            total - offer,
            p.invoice,
            preferences.draftLanguage,
          )
      : null;
  function change(amount: bigint) {
    if (amount > ceiling) return;
    setTested(null);
    if (personal && payment && earlyDate) {
      edit({
        personal: {
          ...personal,
          paymentId: payment.id,
          advance: amount ? { date: earlyDate, amount } : undefined,
        },
        offerBase: { price: reference, date: earlyDate },
      });
    } else if (!personal) edit({ cap: amount, early: amount });
  }
  const renewal =
    stale && !personal && l.renewal && t.seen === l.renewalRevision - 1;
  const revised = verified && p.price > verified.price;
  function review(price: bigint) {
    setTested(null);
    update({ plan: { ...p, price }, seen: l.revision, prior: undefined });
  }
  const terms = () => edit({}, personal ? "collection" : "split");
  const remainingDate = due ? dateLabel(dayNumber(due)) : "Mar " + p.invoice;
  const comparingQuote = p.price === reference && !applied && !testing;
  const canDraft =
    verified &&
    !stale &&
    !testing &&
    !historical &&
    !f.blocked &&
    f.breach &&
    offer > 0n;
  return (
    <>
      <Card
        data-slot="counteroffer"
        className={
          "mb-3 bg-card [&>[data-slot=card-content]]:mt-3 [&>[data-slot=card-header]]:gap-1 [@media(max-height:780px)]:py-3 [@media(max-height:780px)]:[&>[data-slot=card-content]]:mt-1 " +
          (stale ? "notice" : "")
        }
        title="Counteroffer"
        actions={
          <>
            <Badge variant="secondary" className="text-xs">
              {p.locked && !personal && <LockKeyhole />}
              {item} · {when}
            </Badge>
            {!f.blocked && t.code.includes(blocks.chart) && (
              <ActionButton
                size="icon-sm"
                aria-label="Show timeline"
                hint="Show current plan timeline"
                onClick={(event) => {
                  const timeline = event.currentTarget
                    .closest("article")
                    ?.querySelector<HTMLElement>(".timeline");
                  timeline?.scrollIntoView({ block: "start" });
                  timeline
                    ?.querySelector<HTMLElement>("button")
                    ?.focus({ preventScroll: true });
                }}
              >
                <ChartNoAxesCombined />
              </ActionButton>
            )}
          </>
        }
      >
        {stale && (
          <ComposerBanner.Root
            detached
            variant="warning"
            density="comfortable"
            tabIndex={-1}
            data-offer-review=""
            className="mb-3 outline-none before:rounded-lg before:shadow-none dark:before:shadow-none"
            role="status"
          >
            <ComposerBanner.Row>
              <ComposerBanner.Icon className="text-warning-foreground">
                <History />
              </ComposerBanner.Icon>
              <ComposerBanner.Content className="flex-wrap gap-x-2">
                <span className="font-medium">
                  {renewal
                    ? "€200 software renewal · March 9"
                    : t.prior?.source || "Assumptions changed"}
                </span>
                <span className="text-muted-foreground">
                  {revised && !historical && offer > 0n
                    ? "Review to update the draft"
                    : "Review this change"}
                </span>
              </ComposerBanner.Content>
            </ComposerBanner.Row>
          </ComposerBanner.Root>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-medium">Client offer by {by}</span>
          <Input
            label="Client offer"
            prefix={currency}
            text={amountText(offer, currency)}
            className="w-32"
            inputMode={minorDigits(currency) === 0 ? "numeric" : "decimal"}
            onText={(text) => {
              const value = parseAmount(text, currency);
              if (value === null || value < 0n || value > ceiling) return false;
              change(value);
              return true;
            }}
          />
        </div>
        {payment && limit !== null && (
          <div className="mt-1 text-xs text-muted-foreground">
            Client cap {native(limit)} ·{" "}
            <InlineButton onClick={terms}>Edit payment terms</InlineButton>
          </div>
        )}
        {ceiling > 0n && ceiling <= BigInt(Number.MAX_SAFE_INTEGER) && (
          <Slider
            goal
            label="Advance amount"
            value={Number(offer)}
            max={Number(ceiling)}
            format={(v) => native(BigInt(v))}
            marker={
              comparingQuote && needed && needed <= ceiling
                ? { value: Number(needed), label: "Needed" }
                : undefined
            }
            onChange={(v) => change(BigInt(v))}
            onDragStart={begin}
            onDragEnd={end}
          />
        )}
        <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-xs text-muted-foreground tabular-nums">
          {!comparingQuote ? (
            <>
              <span>Original quote {cost(reference)}</span>
              <span>
                {native(total - offer)} due {remainingDate}
              </span>
            </>
          ) : needed !== undefined ? (
            <>
              <span>
                {cost(reference)} needs{" "}
                <b className="text-foreground">{native(needed)}</b> early
              </span>
              {needed > offer ? (
                <span className="whitespace-nowrap font-medium text-foreground">
                  {native(needed - offer)} short
                </span>
              ) : (
                <span className="good">Offer covers it</span>
              )}
            </>
          ) : (
            <span>
              Remaining payment of {native(total - offer)} due {remainingDate}
            </span>
          )}
        </div>
        {verified ? (
          <OfferOutcome
            verified={verified}
            testing={!!testing}
            renewal={renewal}
          />
        ) : (
          <div
            role="status"
            className="verdict mt-4 border-t border-border/60 pt-3 text-sm"
          >
            {bound.kind === "blocked"
              ? "Enter a rate for " +
                bound.blocked.label +
                " to calculate the limit."
              : bound.kind === "impossible"
                ? "Even without the purchase, you’re " +
                  account(l.reserve - bound.result.breach.balance) +
                  " below reserve on " +
                  day(bound.result.breach.day) +
                  "."
                : "This offer could not be verified."}{" "}
            <InlineButton onClick={terms}>Review payment terms</InlineButton>
          </div>
        )}
        {payment && <RenewalTests row={payment} offer={solveAdvance(l, p)} />}
        {historical && (
          <small className="mt-2">
            Historical scenario. The advance date has passed.
          </small>
        )}
        {(verified || stale) && (
          <div
            data-slot="offer-actions"
            className={
              "sticky bottom-0 z-4 -mb-1 mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-2 border-t border-border/60 bg-card pt-3 pb-1 " +
              (canDraft ? "" : "@min-[620px]:gap-y-1")
            }
          >
            <div className="flex flex-wrap items-center gap-2 @max-[420px]:[&>button]:text-sm">
              {stale ? (
                <>
                  {revised && (
                    <Button
                      size="sm"
                      className="@max-[450px]:px-2 @max-[450px]:text-xs!"
                      onClick={() => review(verified.price)}
                    >
                      Review and use {cost(verified.price)} <ArrowRight />
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    disabled={!!f.blocked}
                    size="sm"
                    className="@max-[450px]:px-2 @max-[450px]:text-xs!"
                    onClick={() => review(p.price)}
                  >
                    {revised ? "Keep current price" : "Mark reviewed"}
                  </Button>
                </>
              ) : (
                verified && (
                  <>
                    {!applied ? (
                      <Button
                        size="sm"
                        variant={
                          verified.price > p.price ? "ghost-muted" : "default"
                        }
                        onClick={() => {
                          setTested(null);
                          edit({ price: verified.price });
                        }}
                      >
                        {testing ? (
                          <>
                            <Undo2 /> Undo {unit}
                          </>
                        ) : (
                          <>
                            Use {cost(verified.price)} <ArrowRight />
                          </>
                        )}
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="ghost-muted"
                        onClick={() => {
                          setTested(verified.price + 1n);
                          edit({ price: verified.price + 1n });
                        }}
                      >
                        Try {unit} more
                      </Button>
                    )}
                    {!testing && (
                      <TestPrice
                        price={p.price}
                        reference={reference}
                        limit={verified.price}
                        currency={personal ? l.accountCurrency : "JPY"}
                        onApply={(price) => {
                          setTested(null);
                          edit({ price });
                        }}
                      />
                    )}
                  </>
                )
              )}
              {canDraft && (
                <small>Use this price or less to preview the draft.</small>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-4 text-xs text-muted-foreground @max-[620px]:w-full">
              <InlineButton
                tone="muted"
                onClick={terms}
                className="min-h-6 gap-1"
              >
                Payment terms <ArrowUpRight className="size-3" />
              </InlineButton>
              {!personal && !f.blocked && (
                <span className="tabular-nums">
                  €1 = ${l.rates.eur} · $1 = ¥{l.rates.jpy} · No fees
                </span>
              )}
            </div>
          </div>
        )}
      </Card>
      {request && <ClientRequest compact key={request} text={request} />}
    </>
  );
}

type Verified = Extract<ReturnType<typeof offerLimit>, { kind: "limit" }>;

function OfferOutcome({
  verified,
  testing,
  renewal,
}: {
  verified: Verified;
  testing: boolean;
  renewal: boolean;
}) {
  const { l, p, t, f, baseline, show } = useWork();
  const account = (v: bigint) => formatAmount(v, l.accountCurrency);
  const cost = p.personal ? account : yen;
  const stale = t.seen !== l.revision;
  const outcome = testing ? verified.more : verified.result;
  const low = outcome.lowest;
  const atLimit = p.price === verified.price;
  const price = cost(testing ? p.price : verified.price);
  const balance = account(low.balance);
  const day = (d: number) => (p.personal ? dateLabel(d) : "Mar " + d);
  const current = !f.blocked && !testing && (!atLimit || stale) && f.lowest;
  const previous = stale && t.prior?.summary;
  const samePrice = previous === cost(p.price) + " limit";
  const title = testing
    ? "Test price"
    : stale
      ? renewal
        ? "After renewal"
        : "Revised budget"
      : spaces[l.space].item + " limit";
  const length = Math.max(price.length, balance.length);
  const measure =
    length > 13
      ? "text-lg wrap-anywhere"
      : length > 9
        ? "text-[clamp(1rem,4.3cqi,1.7rem)]"
        : "text-[clamp(1.25rem,6cqi,2rem)]";
  return (
    <div
      className="verdict mt-3 border-t border-border/60 pt-3 tabular-nums [@media(max-height:780px)]:mt-2 [@media(max-height:780px)]:pt-2"
      aria-live="polite"
      aria-atomic="true"
    >
      <div
        data-slot="offer-outcome"
        className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-x-2 gap-y-1 text-xs text-muted-foreground [@media(max-height:780px)]:gap-y-0.5"
      >
        <div>{title}</div>
        <div className="col-start-3">
          {atLimit || testing ? "Low on " : "Low at limit · "}
          {day(low.day)}
        </div>
        <div
          className={
            "decision-dashboard-card-headline min-w-0 font-semibold leading-tight tracking-tight text-foreground " +
            measure
          }
        >
          <AnimatedAmount text={price} />
          {stale && (
            <span className="text-xs font-normal tracking-normal text-muted-foreground">
              {" "}
              limit
            </span>
          )}
        </div>
        <span className="flex items-center justify-center gap-1 px-1 @min-[450px]:px-5">
          <ArrowRight aria-hidden className="size-4" />
          <span className="@max-[410px]:sr-only">leaves</span>
        </span>
        <div
          className={
            "decision-dashboard-card-headline min-w-0 font-semibold leading-tight tracking-tight " +
            measure +
            (testing ? " bad" : " good")
          }
        >
          <AnimatedAmount text={balance} />
        </div>
        {current ? (
          <div className="col-span-3 mt-0.5">
            {samePrice ? (
              <>
                At the previous <s>{previous}</s>
              </>
            ) : (
              <>At the current price of {cost(p.price)}</>
            )}
            , the low is{" "}
            <InlineButton
              tone="muted"
              className={current.balance < l.reserve ? "bad" : ""}
              onClick={() => show(current.day)}
            >
              {account(current.balance)}
            </InlineButton>
            {current.day !== low.day && " on " + day(current.day)}.
          </div>
        ) : (
          <>
            <span>
              {testing ? cost(1n) + " above limit" : "Applied to this plan"}
            </span>
            <span className="col-start-3">
              {testing
                ? account(l.reserve - low.balance) + " below reserve"
                : "Reserve protected"}
            </span>
          </>
        )}
      </div>
      {previous && !samePrice && (
        <small className="mt-1">Previously {previous}</small>
      )}
      <OfferChart
        accountCurrency={l.accountCurrency}
        rows={outcome.series}
        limitRows={verified.result.series}
        original={baseline.blocked ? verified.result.series : baseline.series}
        low={low}
        reserve={l.reserve}
        calendar={!!p.personal}
        renewal={renewal}
      />
    </div>
  );
}
