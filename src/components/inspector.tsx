import { DeltaBadge } from "@/visuals/charts/BalanceComparison";
import { PersonalInspector } from "./personal-inspector";
import { formatAmount } from "../lib/currencies";
/* Review controls adapted from apps/web/src/components/DiffPanel.tsx
 * @ 0cf50e1 and Thesys dashboard/src/components/shared/DeltaBadge @ ddaec48.
 * MIT, see LICENSE.shell and LICENSE.visuals. */
import { useId, useState } from "react";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/shell/components/ui/table";
import { Alert, AlertDescription } from "@/shell/components/ui/alert";
import { Badge } from "@/shell/components/ui/badge";
import { Label } from "@/shell/components/ui/label";
import { Slider } from "@/shell/components/ui/slider";
import { Switch } from "@/shell/components/ui/switch";
import { ToggleGroup, Toggle } from "@/shell/components/ui/toggle-group";
import { RightPanelMaximizeControl } from "@/shell/components/chat/PanelLayoutControls";
import { DiffPanelShell } from "@/shell/components/DiffPanelShell";
import { Button, InlineButton } from "@/shell/components/ui/button";
import {
  SettingsSection,
  SettingResetButton,
} from "@/shell/components/settings/settingsLayout";
import { ActionButton } from "@/shell/components/ui/action-button";
import { ChoiceSelect } from "@/shell/components/ui/choices";
import { ReportingCurrency } from "./settings";
import {
  ArrowDownLeft,
  Camera,
  ChevronRight,
  House,
  Laptop,
  LockKeyhole,
  LockKeyholeOpen,
  Plus,
  ShieldCheck,
  Wallet,
  X,
  Trash2,
  ArrowLeft,
  ArrowRightLeft,
} from "lucide-react";
import { Input, NumberField, useWork } from "./context";
import { balanceOn } from "../lib/forecast";
import { spaces, sample } from "../lib/ledger";
import { convert, decimal, money, type Currency } from "../lib/money";
import { tryDate } from "../lib/scenarios";
import { blocks } from "../lib/layout-language";

const days = Array.from({ length: 31 }, (_, i) => ({
  value: i + 1,
  label: "Mar " + (i + 1),
}));

// Reserve the action column even for rows without a lock or remove button.
const cashFlowRow =
  "grid w-full grid-cols-[1rem_minmax(0,1fr)_5rem_2rem] items-center gap-x-2 py-2.5 ps-3 pe-1.5 " +
  "@max-[17.75rem]/flow:grid-cols-[minmax(0,1fr)_5rem_2rem] md:@max-[17.75rem]/flow:gap-x-1 @max-[17.75rem]/flow:[&>svg:first-child]:hidden " +
  "*:data-[slot=select-trigger]:h-8 *:data-[slot=select-trigger]:w-full max-md:*:data-[slot=select-trigger]:h-11 max-md:*:data-[slot=select-trigger]:text-sm";
const fixedDate = "ps-2 text-sm text-muted-foreground";

function Day({ id }: { id: "invoice" | "purchase" }) {
  const { p, edit } = useWork();
  return (
    <ChoiceSelect
      compact
      items={days}
      value={p[id]}
      label={id === "invoice" ? "Invoice day" : "Purchase day"}
      disabled={id === "purchase" && p.locked}
      onChange={(day) => edit(tryDate(p, id, day))}
    />
  );
}

function Assumptions({ add }: { add: () => void }) {
  const { l, p, t, edit, setLedger, show, begin, end } = useWork();
  const reserveId = useId();
  const rateId = useId();
  const defaults = sample(l.space);
  const s = spaces[l.space];
  const Item = l.space === "Studio" ? Camera : Laptop;
  return (
    <>
      <SettingsSection compact title="Cash flow" className="@container/flow">
        <Button
          size="multiline"
          variant="ghost"
          className="w-full rounded-t-xl rounded-b-none border-0 p-0 text-left text-sm font-normal"
          onClick={() => show(1)}
        >
          <span className={cashFlowRow}>
            <Wallet className="size-4 justify-self-center" />
            <span>
              Opening balance<small>{money(s.opening)}</small>
            </span>
            <span className={fixedDate}>Mar 1</span>
            <ChevronRight className="size-4 justify-self-center" />
          </span>
        </Button>
        <div className={cashFlowRow}>
          <ArrowDownLeft size={16} className="good shrink-0" />
          <div>
            {s.payer}
            <small>{money(s.income, "EUR")}</small>
          </div>
          <Day id="invoice" />
        </div>
        <div className={cashFlowRow}>
          <Item size={16} className="shrink-0 text-icon-muted" />
          <div>
            {s.item}
            <small>{money(p.price, "JPY")}</small>
          </div>
          <Day id="purchase" />
          <ActionButton
            size="icon"
            className={
              "justify-self-center max-md:size-11" + (p.locked ? " gold" : "")
            }
            aria-pressed={p.locked}
            aria-label={
              (p.locked ? "Unlock " : "Lock ") + s.item.toLowerCase() + " date"
            }
            onClick={() =>
              edit(
                { locked: !p.locked },
                !p.locked && p.invoice > 11 && !t.code.includes(blocks.counter)
                  ? "split"
                  : undefined,
              )
            }
          >
            {p.locked ? <LockKeyhole /> : <LockKeyholeOpen />}
          </ActionButton>
        </div>
        <div className={cashFlowRow}>
          <House size={16} className="text-icon-muted" />
          <div>
            Rent<small>{money(s.rent)} · Fixed bill</small>
          </div>
          <span className={fixedDate}>Mar 12</span>
          <LockKeyhole
            role="img"
            className="gold size-4 justify-self-center max-sm:size-4.5"
            aria-label="Rent is protected"
          />
        </div>
        {l.renewal ? (
          <div className={cashFlowRow}>
            <ArrowRightLeft size={16} className="text-icon-muted" />
            <div>
              Renewal<small>€200</small>
            </div>
            <span className={fixedDate}>Mar 9</span>
            <ActionButton
              size="icon"
              className="justify-self-center max-md:size-11"
              variant="ghost-destructive"
              aria-label="Remove renewal"
              onClick={() => setLedger({ renewal: false })}
            >
              <Trash2 />
            </ActionButton>
          </div>
        ) : (
          <div className="p-1">
            <Button
              className="w-full max-md:h-11"
              size="sm"
              variant="ghost-muted"
              onClick={add}
            >
              <Plus />
              Add bill
            </Button>
          </div>
        )}
      </SettingsSection>
      <SettingsSection compact title="Protected reserve">
        <div className="px-3 py-3">
          <div className="flex items-center gap-2">
            <ShieldCheck size={16} className="text-icon-muted" />
            <Label
              htmlFor={reserveId}
              className="flex-1 text-[13px] font-normal sm:text-[13px]"
            >
              Minimum
            </Label>
            {l.reserve !== defaults.reserve && (
              <SettingResetButton
                label={"Restore " + money(defaults.reserve) + " reserve"}
                inputId={reserveId}
                onReset={() => setLedger({ reserve: defaults.reserve })}
              />
            )}
            <NumberField
              id={reserveId}
              value={l.reserve}
              label="Minimum reserve"
              prefix="$"
              onSet={(value) => setLedger({ reserve: value! })}
            />
          </div>
          <Slider
            label="Reserve slider"
            max={400000}
            step={5000}
            value={Number(l.reserve)}
            format={(value) => money(BigInt(value))}
            onDragStart={begin}
            onDragEnd={end}
            onChange={(value) => setLedger({ reserve: BigInt(value) })}
          />
        </div>
      </SettingsSection>
      <SettingsSection compact title="Exchange rates">
        {(["eur", "jpy"] as const).map((key) => (
          <div
            key={key}
            className="flex items-center justify-between gap-2 px-3 py-2.5"
          >
            <div className="min-w-0 flex-1">
              <Label
                htmlFor={rateId + key}
                className="flex flex-wrap gap-1 text-[13px] font-normal sm:text-[13px]"
              >
                {key === "eur" ? "1 EUR" : "1 USD"}{" "}
                <span className="muted">→</span> {key === "eur" ? "USD" : "JPY"}
              </Label>
              {!l.rates[key] && <Badge variant="warning">Rate needed</Badge>}
            </div>
            {l.rates[key] !== defaults.rates[key] && (
              <SettingResetButton
                label={"Restore " + key.toUpperCase() + " rate"}
                inputId={rateId + key}
                onReset={() =>
                  setLedger({
                    rates: { ...l.rates, [key]: defaults.rates[key] },
                  })
                }
              />
            )}
            <Input
              id={rateId + key}
              label={key === "eur" ? "USD per EUR" : "JPY per USD"}
              text={l.rates[key]}
              prefix={key === "eur" ? "$" : "¥"}
              onText={(value) => {
                if (value && !decimal(value)?.n) return false;
                setLedger({ rates: { ...l.rates, [key]: value } });
                return true;
              }}
            />
          </div>
        ))}
      </SettingsSection>
      <small className="px-1 -mt-3">No exchange fees included</small>
    </>
  );
}

function Review() {
  const [changedOnly, setChangedOnly] = useState(false);
  const switchId = useId();
  const {
    l,
    show,
    f,
    baseline,
    preferences: { currency },
  } = useWork();
  if (f.blocked || baseline.blocked)
    return (
      <Alert variant="warning">
        <AlertDescription>Add missing rates to compare plans.</AlertDescription>
      </Alert>
    );
  const report = (v: bigint) => {
    if (currency === "USD") return v;
    return convert(
      v,
      "USD",
      currency,
      currency === "EUR" ? l.rates.eur : l.rates.jpy,
      currency === "EUR",
    );
  };
  const balances = [12, 31]
    .map((day) => ({
      day,
      original: balanceOn(baseline.series, day),
      current: balanceOn(f.series, day),
    }))
    .filter((row) => !changedOnly || row.original !== row.current);
  const schedule = f.series.flatMap((row) => {
    if (row.id === "opening") return [];
    const original = baseline.series.find((entry) => entry.id === row.id);
    const dateChanged = original && original.day !== row.day;
    const amountChanged = original && original.amount !== row.amount;
    if (
      changedOnly &&
      !dateChanged &&
      !amountChanged &&
      original?.protected === row.protected
    )
      return [];
    return [{ row, original, dateChanged, amountChanged }];
  });
  return (
    <>
      <SettingsSection
        compact
        title={
          <span className="flex min-h-7 items-center">Compare balances</span>
        }
        headerAction={
          <div className="flex items-center gap-2">
            <Label
              htmlFor={switchId}
              className="cursor-pointer text-xs font-normal text-muted-foreground sm:text-xs"
            >
              Changes only
            </Label>
            <Switch
              id={switchId}
              size="sm"
              checked={changedOnly}
              onCheckedChange={setChangedOnly}
            />
          </div>
        }
      >
        <Table className="compare tabular-nums" aria-label="March balances">
          <TableHeader>
            <TableRow>
              <TableHead>March</TableHead>
              <TableHead className="text-right">Original</TableHead>
              <TableHead className="text-right">Scenario</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {balances.map(({ day, original, current }) => (
              <CompareRow
                key={day}
                day={day}
                original={report(original)}
                current={report(current)}
                breach={current < l.reserve}
                currency={currency}
                onClick={() => show(day)}
              />
            ))}
            {!balances.length && (
              <TableRow>
                <TableCell
                  colSpan={3}
                  className="py-4 text-center text-muted-foreground"
                >
                  Both balances are unchanged.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
        <div className="flex items-center justify-between gap-2 p-3">
          <div>
            Report in<small>Bills clear in USD.</small>
          </div>
          <ReportingCurrency compact />
        </div>
      </SettingsSection>
      <SettingsSection compact title="Schedule">
        {schedule.map(({ row, original, dateChanged, amountChanged }) => (
          <div
            key={row.id}
            className="flex items-center justify-between gap-2 px-3 py-2.5"
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                {row.label}
                {row.protected && (
                  <Badge variant="secondary" size="sm">
                    <LockKeyhole /> Locked
                  </Badge>
                )}
              </div>
              <small>
                {original && dateChanged && <>Mar {original.day} → </>}
                Mar {row.day}
              </small>
            </div>
            <div className="text-right tabular-nums">
              {original && amountChanged && (
                <small>
                  <s>{formatAmount(original.amount, original.currency)}</s>
                </small>
              )}
              <InlineButton onClick={() => show(row.day)}>
                {formatAmount(row.amount, row.currency)}
              </InlineButton>
            </div>
          </div>
        ))}
        {!schedule.length && (
          <small className="p-3">No schedule changes.</small>
        )}
      </SettingsSection>
      <SettingsSection compact title="Scenario check">
        <div className="flex items-center justify-between gap-2 px-3 py-2.5">
          Reserve <b>{money(l.reserve)}</b>
        </div>
        <div className="flex items-center justify-between gap-2 px-3 py-2.5">
          Lowest balance{" "}
          <InlineButton onClick={() => show(f.lowest.day)}>
            {money(f.lowest.balance)}
          </InlineButton>
        </div>
        <div className="flex items-center justify-between gap-2 px-3 py-2.5">
          Worst reserve gap{" "}
          <Badge variant={f.gap ? "error" : "success"}>{money(f.gap)}</Badge>
        </div>
      </SettingsSection>
      <small className="px-1">
        Same-day spending is counted before incoming payments.
      </small>
    </>
  );
}
function CompareRow({
  breach,
  day,
  original,
  current,
  currency,
  onClick,
}: {
  breach: boolean;
  day: number;
  original: bigint | null;
  current: bigint | null;
  currency: Currency;
  onClick: () => void;
}) {
  return (
    <TableRow>
      <TableCell className="align-top">{day}</TableCell>
      <TableCell className="text-right align-top">
        {original === null ? (
          "—"
        ) : (
          <InlineButton onClick={onClick}>
            {money(original, currency)}
          </InlineButton>
        )}
      </TableCell>
      <TableCell className="text-right">
        {current === null ? (
          "—"
        ) : (
          <InlineButton
            className={breach ? "bad" : "text-foreground"}
            onClick={onClick}
          >
            {money(current, currency)}
          </InlineButton>
        )}
        {current !== null && original !== null && current !== original && (
          <div>
            <DeltaBadge
              breach={breach}
              current={current}
              previous={original}
              currency={currency}
            />
          </div>
        )}
      </TableCell>
    </TableRow>
  );
}

function Trace({ day, back }: { day: number; back: () => void }) {
  const { f, baseline } = useWork();
  return (
    <>
      <Button size="xs" variant="ghost-muted" onClick={back}>
        <ArrowLeft />
        Back
      </Button>
      <h2 className="text-sm font-medium">March {day} calculation</h2>
      {[f, baseline].map((result, i) =>
        result.blocked ? (
          <p key={i}>Missing rate for {result.blocked.label}</p>
        ) : (
          <SettingsSection compact title={i ? "Original" : "Scenario"} key={i}>
            {result.series
              .filter((row) => row.day <= day)
              .map((row) => (
                <div
                  className="flex items-center justify-between gap-2 px-3 py-2.5"
                  key={row.id}
                >
                  <div>
                    {row.label}
                    <small>
                      Mar {row.day} · {formatAmount(row.amount, row.currency)}
                    </small>
                  </div>
                  <span
                    className={
                      "font-medium tabular-nums " +
                      (row.delta > 0n && row.id !== "opening" ? "good" : "")
                    }
                  >
                    {money(row.delta)}
                  </span>
                </div>
              ))}
            <div className="flex items-center justify-between gap-2 bg-accent/30 px-3 py-2.5 tabular-nums">
              <b>Balance</b>
              <b>{money(balanceOn(result.series, day))}</b>
            </div>
          </SettingsSection>
        ),
      )}
    </>
  );
}
export function Inspector({
  review,
  previewing,
  day,
  maximized,
  toggleMaximized,
  close,
  tab,
  add,
}: {
  review: boolean;
  previewing: boolean;
  maximized: boolean;
  toggleMaximized?: () => void;
  day: number | null;
  close: () => void;
  tab: (review: boolean) => void;
  add: () => void;
}) {
  const { l } = useWork();
  return (
    <DiffPanelShell
      mode="sidebar"
      header={
        <>
          <ToggleGroup
            aria-label="Inspector view"
            className="shrink-0"
            variant="segmented"
            value={day ? [] : [review ? "review" : "assumptions"]}
            onValueChange={([next]) => {
              if (next === "review" || next === "assumptions")
                tab(next === "review");
            }}
          >
            <Toggle value="assumptions">Assumptions</Toggle>
            <Toggle value="review">Review</Toggle>
          </ToggleGroup>
          <div className="flex shrink-0 items-center gap-0.5">
            {toggleMaximized && (
              <RightPanelMaximizeControl
                maximized={maximized}
                onToggle={toggleMaximized}
              />
            )}
            <ActionButton
              size="icon-xs"
              variant="ghost-muted"
              onClick={close}
              aria-label="Close inspector"
              className="max-md:size-11"
            >
              <X />
            </ActionButton>
          </div>
        </>
      }
    >
      <div
        className="inspector finance min-h-0 flex-1 overflow-y-auto space-y-6 px-4 py-5 text-sm tabular-nums max-md:**:data-[slot=input]:min-h-11"
        data-maximized={maximized}
        inert={previewing}
        aria-busy={previewing}
      >
        <div
          className={
            maximized ? "mx-auto max-w-3xl space-y-5 py-3" : "space-y-5"
          }
        >
          {l.space === "Personal" ? (
            <PersonalInspector
              day={day}
              review={review}
              back={() => tab(review)}
            />
          ) : day ? (
            <Trace day={day} back={() => tab(review)} />
          ) : review ? (
            <Review />
          ) : (
            <Assumptions add={add} />
          )}
        </div>
      </div>
    </DiffPanelShell>
  );
}
