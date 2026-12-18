/* Form controls adapted from Thesys intelligent-ui/Slider @ ddaec48 and
 * apps/web/src/components/settings/AppearanceSettingsPanel.tsx
 * @ 0cf50e1. MIT, see LICENSE.visuals and LICENSE.shell. */
import { ComposerPendingUserInputPanel } from "@/shell/components/chat/ComposerPendingUserInputPanel";
import { Alert, AlertTitle, AlertDescription } from "@/shell/components/ui/alert";
import { Skeleton } from "@/shell/components/ui/skeleton";
import { Card } from "@/shell/components/ui/card";
import { Badge } from "@/shell/components/ui/badge";
import { Button, InlineButton } from "@/shell/components/ui/button";
import { Label } from "@/shell/components/ui/label";
import { SettingResetButton } from "@/shell/components/settings/settingsLayout";
import { Slider } from "@/shell/components/ui/slider";
import { ButtonGroup } from "@/shell/components/ui/group";
import { useId, useState, type ComponentType } from "react";
import {
  Check,
  CircleCheck,
  AlertTriangle,
  LockKeyhole,
  ArrowRight,
  Copy,
  FileCheck2,
  CircleHelp,
} from "lucide-react";
import {
  createLibrary,
  defineComponent,
  Renderer,
} from "../../vendor/layout/react";
import { z } from "zod/v4";
import { useWork, NumberField } from "./context";
import { TimelineUserMessageRow } from "@/shell/components/chat/TimelineUserMessageRow";
import {
  PersonalVerdict,
  PersonalChanges,
  SpendingLimit,
  PaymentTiming,
  LedgerTable,
} from "./personal";
import { AccountBalances, StatementCheck } from "./accounts";
import { ApprovalNotice, DecisionHistory } from "./history";
import { PlanningTools } from "./planning";
import { SpendingInsights } from "./spending";
import { SubscriptionWatch } from "./subscriptions";
import { PersonalChart } from "./personal-chart";
import { Timeline } from "./timeline";
import { balanceOn, forecast } from "../lib/forecast";
import { money, settle } from "../lib/money";
import { maximumPrice, solve } from "../lib/solver";
import { spaces } from "../lib/ledger";
import { advanceDay, tryDate } from "../lib/scenarios";
import { displayCode, proposal } from "../lib/tools";
import { blocks, type Block } from "../lib/layout-language";

function Verdict() {
  const { p, t, l, f, show, editQuestion } = useWork();
  const b = !f.blocked && f.breach;
  const isPrice = t.code.includes("PriceControl");
  return (
    <>
      <TimelineUserMessageRow
        question={t.lastPrompt || t.question}
        onEdit={editQuestion}
      />
      <Alert
        className="verdict my-5 border-none bg-transparent px-0 py-0 dark:bg-transparent"
        variant={b || f.blocked ? "error" : "success"}
        controlAlignment="first-line"
        role="status"
      >
        {b || f.blocked ? <AlertTriangle /> : <CircleCheck />}
        <AlertTitle className="text-[15px] text-foreground">
          {f.blocked
            ? "Rate needed"
            : b
              ? "Reserve at risk"
              : p.early
                ? "Conditional"
                : "On track"}
        </AlertTitle>
        <AlertDescription className="text-sm leading-relaxed text-muted-foreground!">
          {f.blocked ? (
            <p>
              Add a {f.blocked.currency} rate for{" "}
              {f.blocked.label.toLowerCase()} to check this plan.
            </p>
          ) : b ? (
            <p>
              On{" "}
              <InlineButton className="bad" onClick={() => show(b.day)}>
                March {b.day}
              </InlineButton>
              , your projected balance is{" "}
              <strong className="bad">{money(b.balance)}</strong>.{" "}
              {b.balance < 0n && b.id === "rent" && (
                <>{money(-b.balance)} short of rent. </>
              )}
              You need {money(l.reserve - b.balance)} to keep your reserve.
            </p>
          ) : (
            <p>
              {p.early ? "With the split, you" : "You"}’ll have{" "}
              <InlineButton className="gold" onClick={() => show(12)}>
                {money(balanceOn(f.series, 12))}
              </InlineButton>{" "}
              after rent on March 12.{!isPrice && " Reserve protected."}
            </p>
          )}
        </AlertDescription>
      </Alert>
    </>
  );
}

function Changes() {
  const { t, l, f, edit, update } = useWork();
  if (t.seen === l.revision) return null;
  const result = solve(l, t.plan);
  const renew = l.renewal && t.seen === l.renewalRevision - 1;
  return (
    <Card
      className="tool notice"
      badge={<Badge variant="warning">Review</Badge>}
      title={renew ? "€200 software renewal · March 9" : "Assumptions changed"}
    >
      <p>
        {t.plan.early > 0n && "Previous draft is out of date. "}
        {!f.blocked && f.breach
          ? "March " +
            f.breach.day +
            " is " +
            money(l.reserve - f.breach.balance) +
            " below your reserve. "
          : ""}
        {result.reason === "split" &&
          "The minimum early payment is now " +
            money(result.early, "EUR") +
            "."}
      </p>
      {result.reason === "split" && t.plan.early > 0n ? (
        <Button
          size="sm"
          variant="default"
          onClick={() => edit({ early: result.early }, "split")}
        >
          Review {money(result.early, "EUR")} proposal <ArrowRight />
        </Button>
      ) : (
        <Button
          size="sm"
          variant="outline"
          onClick={() => update({ seen: l.revision })}
        >
          Mark reviewed
        </Button>
      )}
    </Card>
  );
}

function Options() {
  const { p, l, edit, f } = useWork();
  const result = solve(l, p);
  const later = tryDate(p, "purchase", 22);
  const alt = forecast(l, later);
  if (f.blocked || alt.blocked) return null;
  const noDelay = p.locked || p.purchase >= 22 || !!alt.breach;
  return (
    <Card
      title="Compare options"
      className="tool"
      actions={
        <Badge variant="secondary">
          <LockKeyhole />
          Rent · Mar 12
        </Badge>
      }
    >
      <ComposerPendingUserInputPanel
        label="Purchase options"
        options={[
          {
            label: "Move the purchase to March 22",
            description: p.locked
              ? "Purchase date locked"
              : p.purchase >= 22
                ? "Purchase already scheduled for March " + p.purchase
                : alt.breach
                  ? "Still below reserve"
                  : money(balanceOn(alt.series, 12)) + " after rent",
            onSelect: noDelay ? undefined : () => edit(later, "purchase"),
          },
          {
            label:
              "Keep March " +
              p.purchase +
              (result.reason === "split"
                ? " and split the invoice"
                : " as the purchase date"),
            description:
              result.reason === "split"
                ? "Request " + money(result.early, "EUR") + " by March 11"
                : reason[result.reason],
            selected:
              result.reason === "safe" ||
              (result.reason === "split" && p.early === result.early),
            onSelect:
              result.reason === "split"
                ? () => edit({ locked: true }, "split")
                : undefined,
          },
        ]}
      />
    </Card>
  );
}
const reason = {
  safe: "No advance needed for this plan.",
  cap: "The cap is too low. Can you renegotiate?",
  missing: "Add the missing exchange rate first.",
  timing: "A March 11 advance cannot fix this schedule.",
  insufficient: "Even the full invoice cannot protect every date.",
};

function SplitEditor() {
  const { p, l, edit, t } = useWork();
  const capId = useId();
  const earlyId = useId();
  const canAdvance = p.invoice > advanceDay;
  const result = solve(l, p);
  const total = spaces[l.space].income;
  const applied = result.reason === "split" && p.early === result.early;
  return (
    <Card
      title="Split the invoice"
      className="tool"
      actions={<Badge variant="secondary">{money(total, "EUR")} total</Badge>}
    >
      {result.reason === "split" ? (
        <p className="lead">
          Request <strong className="gold">{money(result.early, "EUR")}</strong>{" "}
          by March 11 and {money(result.remainder, "EUR")} on March {p.invoice}.
        </p>
      ) : (
        <p>{reason[result.reason]}</p>
      )}
      <div className="grid grid-cols-2 gap-3 @min-[26rem]:grid-cols-3">
        <div className="min-w-0 space-y-1.5">
          <div className="flex min-h-5 items-center justify-between gap-1.5">
            <Label
              htmlFor={capId}
              className="text-xs text-muted-foreground sm:text-xs"
            >
              Client cap
            </Label>
            {p.cap !== null && canAdvance && (
              <SettingResetButton
                label="Remove cap"
                inputId={capId}
                onReset={() => edit({ cap: null })}
              />
            )}
          </div>
          <NumberField
            id={capId}
            className="w-full"
            disabled={!canAdvance}
            label="Client cap"
            value={p.cap}
            optional
            max={total}
            prefix="€"
            onSet={(cap) => {
              const early = cap !== null && p.early > cap ? cap : p.early;
              edit({ cap, early });
            }}
          />
        </div>
        <div className="min-w-0 space-y-1.5">
          <Label
            htmlFor={earlyId}
            className="flex min-h-5 text-xs text-muted-foreground sm:text-xs"
          >
            Early payment
          </Label>
          <NumberField
            id={earlyId}
            className="w-full"
            disabled={!canAdvance || p.cap === 0n}
            label="Early payment"
            value={p.early}
            max={canAdvance ? (p.cap ?? total) : 0n}
            prefix="€"
            onSet={(early) => edit({ early: early! })}
          />
        </div>
        <div className="col-span-2 flex items-center justify-between gap-1.5 text-xs font-medium text-muted-foreground @min-[26rem]:col-span-1 @min-[26rem]:flex-col @min-[26rem]:items-start @min-[26rem]:justify-end @min-[26rem]:pl-2">
          <span>Due March {p.invoice}</span>
          <output
            className="flex min-h-7 items-center text-sm tabular-nums text-foreground"
            htmlFor={earlyId}
          >
            {money(total - p.early, "EUR")}
          </output>
        </div>
      </div>
      {!canAdvance && (
        <small>
          Choose an invoice date after March {advanceDay} to split the payment.
        </small>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2 empty:hidden">
        {result.reason === "split" && (
          <>
            <Button
              size="sm"
              variant="default"
              disabled={applied && t.seen === l.revision}
              onClick={() => edit({ early: result.early }, "split")}
            >
              {applied && t.seen === l.revision ? (
                <>
                  <Check />
                  Minimum applied
                </>
              ) : (
                "Try " + money(result.early, "EUR") + " split"
              )}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => edit({ early: result.early - 1n }, "proof")}
            >
              Try one cent less
            </Button>
            {!t.code.includes("ProofTrace") && (
              <Button
                size="sm"
                variant="ghost-muted"
                onClick={() => edit({}, "proof")}
              >
                <CircleHelp />
                Why this much?
              </Button>
            )}
          </>
        )}
        {result.reason === "cap" && p.cap !== null && (
          <Button
            size="sm"
            variant="outline"
            disabled={p.early === p.cap}
            onClick={() => edit({ early: p.cap! })}
          >
            Try capped payment
          </Button>
        )}
      </div>
    </Card>
  );
}

function Proof() {
  const { l, p } = useWork();
  const result = solve(l, p);
  if (result.reason !== "split") return null;
  return (
    <Card
      className="tool"
      badge={<FileCheck2 size={16} />}
      title="Minimum verified"
    >
      <p>
        {money(result.early, "EUR")} settles as{" "}
        {money(settle(result.early, "EUR", l.rates)!)} and keeps every posting
        at or above {money(l.reserve)}. One cent less (
        {money(result.early - 1n, "EUR")}) leaves{" "}
        <strong className="bad">{money(result.proof.balance)}</strong> on March{" "}
        {result.proof.day}.
      </p>
    </Card>
  );
}

function Price() {
  const { p, l, edit, begin, end } = useWork();
  const priceId = useId();
  const max = maximumPrice(l, p);
  return (
    <Card
      className="tool"
      title="Spending limit"
      actions={
        max !== null && (
          <Badge variant={p.price > max ? "warning" : "success"}>
            {p.price > max
              ? "Over limit"
              : p.price === max
                ? "At limit"
                : "Within limit"}
          </Badge>
        )
      }
    >
      {max === null ? (
        <p>No verified purchase amount with these assumptions.</p>
      ) : (
        <>
          <p>
            Without an advance, you can spend up to{" "}
            <strong className="gold">{money(max, "JPY")}</strong> (
            {money(settle(max, "JPY", l.rates)!)}) on March {p.purchase}.
          </p>
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor={priceId} className="flex-1 text-sm">
              {spaces[l.space].item} price
            </Label>
            {p.price !== spaces[l.space].price && (
              <SettingResetButton
                label="Restore original price"
                inputId={priceId}
                onReset={() => edit({ price: spaces[l.space].price })}
              />
            )}
            <NumberField
              id={priceId}
              label="Purchase price in yen"
              prefix="¥"
              scale={0}
              value={p.price}
              onSet={(price) => edit({ price: price! })}
            />
          </div>
          <Slider
            label="Purchase price"
            value={Number(p.price)}
            max={Math.max(Number(max) * 2, Number(spaces[l.space].price))}
            marker={{ value: Number(max), label: "Limit" }}
            format={(value) => money(BigInt(value), "JPY")}
            onDragStart={begin}
            onDragEnd={end}
            onChange={(value) => edit({ price: BigInt(value) })}
          />
          <ButtonGroup className="mt-4" aria-label="Test the spending limit">
            <Button
              size="sm"
              variant="default"
              disabled={p.price === max}
              onClick={() => edit({ price: max })}
            >
              Use limit
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={p.price === max + 1n}
              onClick={() => edit({ price: max + 1n })}
            >
              Try ¥1 more
            </Button>
          </ButtonGroup>
        </>
      )}
    </Card>
  );
}

function Draft() {
  const { p, t, l, notify, preferences } = useWork();
  const [copied, setCopied] = useState("");
  const result = solve(l, p);
  if (
    result.reason !== "split" ||
    result.early !== p.early ||
    t.seen !== l.revision
  )
    return null;
  const text = proposal(l, p, preferences.draftLanguage)!;
  return (
    <Card
      className="tool"
      title="Client draft"
      actions={
        <Button
          size="sm"
          variant="ghost-muted"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text);
              setCopied(text);
            } catch {
              notify("Select the draft and copy it manually.");
            }
          }}
        >
          {copied === text ? (
            <>
              <Check />
              Copied
            </>
          ) : (
            <>
              <Copy />
              Copy draft
            </>
          )}
        </Button>
      }
    >
      <p className="draft">{text}</p>
      <small>Proposal only. No message sent or payment recorded.</small>
    </Card>
  );
}

function bind(key: Block, Component: ComponentType) {
  const [name, id] = blocks[key].split(/\("|"\)/);
  return defineComponent({
    name,
    description: name + " for " + id,
    props: z.object({ id: z.literal(id) }),
    component: ({ props }) => (props.id === id ? <Component /> : null),
  });
}
function byWorkspace(Sample: ComponentType, Personal: ComponentType) {
  return function BoundBlock() {
    const { l } = useWork();
    return l.space === "Personal" ? <Personal /> : <Sample />;
  };
}
const components = [
  bind("verdict", byWorkspace(Verdict, PersonalVerdict)),
  bind("chart", byWorkspace(Timeline, PersonalChart)),
  bind("options", Options),
  bind("split", SplitEditor),
  bind("price", Price),
  bind("proof", Proof),
  bind("draft", Draft),
  bind("change", byWorkspace(Changes, PersonalChanges)),
  bind("ledger", LedgerTable),
  bind("accounts", AccountBalances),
  bind("reconcile", StatementCheck),
  bind("budget", SpendingLimit),
  bind("collection", PaymentTiming),
  bind("history", DecisionHistory),
  bind("planner", PlanningTools),
  bind("spending", SpendingInsights),
  bind("subscriptions", SubscriptionWatch),
];
const Decision = defineComponent({
  name: "Decision",
  description: "A decision and its controls",
  props: z.object({ items: z.array(z.union(components.map((c) => c.ref))) }),
  component: ({ props, renderNode }) => <>{renderNode(props.items)}</>,
});
const library = createLibrary({
  root: "Decision",
  components: [Decision, ...components],
});
// Adapted from components/DiffPanelShell.tsx @ 0cf50e1.
function PendingChart() {
  return (
    <div
      aria-hidden
      className="overflow-hidden rounded-2xl border border-border/80 bg-card/70 p-4 sm:p-5"
    >
      <div className="flex h-8 items-center gap-2">
        <Skeleton shape="pill" className="h-3 w-2/5 max-w-52" />
        <Skeleton className="ms-auto size-5" />
        <Skeleton className="size-5" />
      </div>
      <div className="flex h-6 items-center gap-2">
        <div className="h-px flex-1 bg-border/40" />
        <Skeleton shape="pill" className="h-2.5 w-24" />
        <div className="h-px flex-1 bg-border/40" />
      </div>
      <Skeleton shape="card" className="mt-2 h-40 w-full" />
    </div>
  );
}

// Keep one layout runtime mounted between partial renders and the commit.
export function Surface({ streaming }: { streaming: boolean }) {
  const { t, l } = useWork();
  return (
    <>
      {!streaming && <ApprovalNotice />}
      <Renderer
        library={library}
        response={displayCode(t, l)}
        isStreaming={streaming}
      />
      {streaming && !t.code.includes(blocks.chart) && <PendingChart />}
    </>
  );
}
