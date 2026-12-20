/* T3 Tools Inc. usage/UsagePage.tsx, ui/table and form controls @ 0cf50e1.
 * Thesys dashboard tables/Table/Table.tsx and shared/ViewSwitch @ ddaec48.
 * MIT, see LICENSE.shell and LICENSE.visuals. */
"use client";

import { useState, type FormEvent } from "react";
import {
  ArrowLeftRight,
  CircleAlert,
  CircleCheck,
  Clock3,
  FileUp,
  List,
  Pencil,
  Plus,
  ReceiptText,
  Search,
  Trash2,
} from "lucide-react";
import {
  accountValue,
  amountText,
  formatAmount,
  minorDigits,
  parseAmount,
} from "@/lib/currencies";
import {
  dateLabel,
  dayNumber,
  settledValue,
  transactionSchema,
  type Transaction,
} from "@/lib/transactions";
import { ViewSwitch } from "@/visuals/charts/ViewSwitch";
import { SettingsGroup } from "@/shell/components/settings/SettingsGroup";
import { Alert, AlertDescription } from "@/shell/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "@/shell/components/ui/alert-dialog";
import { Checkbox } from "@/shell/components/ui/checkbox";
import { Badge } from "@/shell/components/ui/badge";
import { Button, InlineButton } from "@/shell/components/ui/button";
import { ChoiceSelect } from "@/shell/components/ui/choices";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shell/components/ui/dialog";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shell/components/ui/empty";
import { Input } from "@/shell/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/shell/components/ui/input-group";
import { Label } from "@/shell/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shell/components/ui/table";
import { CurrencyPicker } from "./currency-picker";

type Props = {
  accountName: string;
  onTransfers: () => void;
  accountCurrency: string;
  rows: Transaction[];
  initial: string;
  onSave: (rows: Transaction[]) => void;
  onImport: () => void;
  onClose: () => void;
};

// Keep the ISO code beside a converted amount when the symbol is ambiguous.
function accountLabel(value: bigint, currency: string) {
  const formatted = formatAmount(value, currency);
  return formatted.includes(currency) ? formatted : formatted + " " + currency;
}

const types: { value: Transaction["kind"]; label: string }[] = [
  { value: "expense", label: "Expense" },
  { value: "income", label: "Income" },
  { value: "invoice", label: "Invoice" },
  { value: "bill", label: "Bill" },
  { value: "subscription", label: "Subscription" },
];
const statuses: { value: Transaction["status"]; label: string }[] = [
  { value: "planned", label: "Planned" },
  { value: "settled", label: "Settled" },
];

export function TransactionStatus({
  status,
}: {
  status: Transaction["status"];
}) {
  return (
    <span className="flex items-center gap-1.5 text-muted-foreground capitalize">
      {status === "settled" ? (
        <CircleCheck className="size-3.5 text-success-foreground" />
      ) : (
        <Clock3 className="size-3.5" />
      )}
      {status}
    </span>
  );
}

// One keyboard stop per row. The description button also covers the row's
// whitespace, date and amount, as in usage/UsagePage.
export function TransactionTable({
  rows,
  accountCurrency,
  onSelect,
}: {
  rows: Transaction[];
  accountCurrency: string;
  onSelect: (entry: Transaction) => void;
}) {
  return (
    <div className="@container/entries min-w-0">
      <Table aria-label="Ledger entries" className="table-fixed tabular-nums">
        <TableHeader>
          <TableRow className="border-border/60 hover:bg-transparent [&_th]:h-8 [&_th]:font-normal [&_th]:text-muted-foreground">
            <TableHead className="hidden w-28 @min-[500px]/entries:table-cell">
              Date
            </TableHead>
            <TableHead>Description</TableHead>
            <TableHead className="hidden w-24 @min-[500px]/entries:table-cell">
              Status
            </TableHead>
            <TableHead className="w-[37%] text-right @min-[500px]/entries:w-[27%]">
              Amount
            </TableHead>
            <TableHead className="w-6">
              <span className="sr-only">Edit</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((entry) => {
            const date = (
              <time dateTime={entry.date}>
                {dateLabel(dayNumber(entry.date), true)}
              </time>
            );
            const settled = settledValue(entry, accountCurrency);
            const isTransfer = entry.transferId || entry.transferCandidate;
            const type = entry.transferId
              ? "Transfer"
              : entry.transferCandidate
                ? "Unmatched transfer"
                : entry.kind;
            return (
              <TableRow
                key={entry.id}
                className="group/entry relative border-border/50 has-focus-visible:bg-muted/50 has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-ring"
              >
                <TableCell className="hidden text-muted-foreground @min-[500px]/entries:table-cell">
                  {date}
                </TableCell>
                <TableCell className="py-2.5">
                  <InlineButton
                    aria-label={
                      (entry.transferId ? "Manage transfer " : "Edit ") +
                      entry.label
                    }
                    title={entry.label}
                    className="flex max-w-full text-sm font-medium after:absolute after:inset-0 after:z-10 hover:no-underline focus-visible:outline-none"
                    onClick={() => onSelect(entry)}
                  >
                    <span className="truncate">{entry.label}</span>
                  </InlineButton>
                  <div className="mt-0.5 text-muted-foreground capitalize whitespace-normal">
                    <span className="hidden @min-[500px]/entries:inline">
                      {type}
                    </span>
                    <span className="@min-[500px]/entries:hidden">
                      {date} · {entry.status}
                      {isTransfer && " · " + type}
                    </span>
                  </div>
                </TableCell>
                <TableCell className="hidden @min-[500px]/entries:table-cell">
                  <TransactionStatus status={entry.status} />
                </TableCell>
                <TableCell className="text-right whitespace-normal wrap-anywhere">
                  <div
                    className={
                      "text-[13px] font-medium" +
                      (entry.amount > 0n && !isTransfer
                        ? " text-success-foreground"
                        : "")
                    }
                  >
                    {entry.amount > 0n && "+"}
                    {formatAmount(entry.amount, entry.currency)}
                  </div>
                  {settled === null ? (
                    <Badge variant="warning" className="mt-1 text-xs">
                      Missing rate
                    </Badge>
                  ) : (
                    entry.currency !== accountCurrency && (
                      <div className="mt-0.5 text-muted-foreground">
                        {accountLabel(settled, accountCurrency)}
                      </div>
                    )
                  )}
                </TableCell>
                <TableCell className="pl-0 text-muted-foreground group-hover/entry:text-foreground group-has-focus-visible/entry:text-foreground">
                  {entry.transferId ? (
                    <ArrowLeftRight className="size-3.5" />
                  ) : (
                    <Pencil className="size-3.5" />
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

export function Transactions({
  accountName,
  onTransfers,
  accountCurrency,
  rows,
  initial,
  onSave,
  onImport,
  onClose,
}: Props) {
  const [page, setPage] = useState(initial);
  const [filter, setFilter] = useState<"all" | "missing">("all");
  const [query, setQuery] = useState("");
  const row = rows.find((entry) => entry.id === page);
  const full = rows.length >= 500;
  if (!row?.transferId && (row || (page === "add" && !full)))
    return (
      <TransactionEditor
        accountName={accountName}
        accountCurrency={accountCurrency}
        row={row}
        rows={rows}
        onSave={onSave}
        onClose={initial === "list" ? () => setPage("list") : onClose}
      />
    );
  const term = query.trim().toLowerCase();
  const missing = rows.filter(
    (entry) => settledValue(entry, accountCurrency) === null,
  );
  const visible = (filter === "missing" ? missing : rows)
    .filter((entry) =>
      [entry.label, entry.date, entry.currency, entry.kind, entry.status].some(
        (value) => value.toLowerCase().includes(term),
      ),
    )
    .sort((a, b) => b.date.localeCompare(a.date));

  return (
    <>
      <DialogHeader className="shrink-0 pr-12">
        <DialogTitle>Transactions</DialogTitle>
        <DialogDescription className="wrap-anywhere">
          {accountName} · {accountCurrency} · {rows.length} of 500 entries
        </DialogDescription>
      </DialogHeader>
      {rows.length > 0 && (
        <div className="space-y-3 px-5 pb-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <InputGroup className="min-w-0 flex-1">
              <InputGroupAddon>
                <Search className="text-muted-foreground" />
              </InputGroupAddon>
              <InputGroupInput
                type="search"
                aria-label="Search transactions"
                placeholder="Search transactions…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </InputGroup>
            <ViewSwitch
              label="Transaction filter"
              value={filter}
              onChange={setFilter}
              options={[
                { value: "all", label: "All transactions", icon: <List /> },
                {
                  value: "missing",
                  label: "Missing rates",
                  icon: <CircleAlert />,
                },
              ]}
            />
          </div>
          {missing.length > 0 && (
            <Alert variant="warning" size="compact" role="status">
              <CircleAlert />
              <AlertDescription>
                {missing.length === 1
                  ? "One entry needs"
                  : missing.length + " entries need"}{" "}
                conversion to {accountCurrency}. Edit{" "}
                {missing.length === 1 ? "it" : "them"} to add the missing{" "}
                {missing.length === 1 ? "rate" : "rates"}.
              </AlertDescription>
            </Alert>
          )}
          {filter === "missing" && (
            <p className="text-xs text-muted-foreground">
              Showing entries with missing rates
            </p>
          )}
        </div>
      )}
      <div className="max-h-[50dvh] min-h-0 overflow-y-auto overscroll-contain px-4 pb-4 sm:px-6">
        {visible.length ? (
          <TransactionTable
            rows={visible}
            accountCurrency={accountCurrency}
            onSelect={(entry) =>
              entry.transferId ? onTransfers() : setPage(entry.id)
            }
          />
        ) : (
          <Empty size="compact">
            <EmptyMedia variant="icon">
              <ReceiptText />
            </EmptyMedia>
            <EmptyHeader>
              <EmptyTitle>
                {!rows.length
                  ? "No transactions yet"
                  : filter === "missing" && !missing.length
                    ? "All rates are set"
                    : "No matches"}
              </EmptyTitle>
              <EmptyDescription>
                {rows.length
                  ? "Change the search or filter to see more entries."
                  : "Add a payment or import a CSV. You can review each entry before importing."}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </div>
      <DialogFooter className="shrink-0 max-sm:flex-row max-sm:flex-wrap max-sm:px-4 max-sm:py-3 max-sm:[&_button]:h-11 max-sm:[&_button]:grow max-sm:[&_button]:px-2 max-sm:[&_button]:text-sm">
        {full && (
          <span
            role="status"
            className="mr-auto self-center text-sm text-muted-foreground"
          >
            Entry limit reached
          </span>
        )}
        <Button variant="outline" disabled={full} onClick={onImport}>
          <FileUp /> Import CSV
        </Button>
        <Button disabled={full} onClick={() => setPage("add")}>
          <Plus /> Add transaction
        </Button>
      </DialogFooter>
    </>
  );
}

function TransactionEditor({
  accountName,
  accountCurrency,
  row,
  rows,
  onClose,
  onSave,
}: Pick<
  Props,
  "accountName" | "rows" | "accountCurrency" | "onSave" | "onClose"
> & {
  row?: Transaction;
}) {
  const [label, setLabel] = useState(row?.label ?? "");
  const [date, setDate] = useState(
    row?.date ?? rows.at(-1)?.date ?? new Date().toISOString().slice(0, 10),
  );
  const [kind, setKind] = useState<Transaction["kind"]>(row?.kind ?? "expense");
  const [status, setStatus] = useState<Transaction["status"]>(
    row?.status ?? "planned",
  );
  const [currency, setCurrency] = useState(row?.currency ?? accountCurrency);
  const [amount, setAmount] = useState(
    row
      ? amountText(row.amount < 0n ? -row.amount : row.amount, row.currency)
      : "",
  );
  const [fixed, setFixed] = useState(
    row?.settlement === undefined
      ? ""
      : amountText(
          row.settlement < 0n ? -row.settlement : row.settlement,
          accountCurrency,
        ),
  );
  const [unmatched, setUnmatched] = useState(!!row?.transferCandidate);
  const [rate, setRate] = useState(row?.rate ?? "");
  const [overridden, setOverridden] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const credit = kind === "income" || kind === "invoice";
  const digits = minorDigits(currency);
  const native = parseAmount(amount.trim(), currency);
  const signed = native && native > 0n ? (credit ? native : -native) : null;
  const foreign = currency !== accountCurrency;
  const quote = foreign ? rate.trim() || undefined : undefined;
  const useFixed = foreign && status === "settled" && !!fixed.trim();
  const actual = useFixed ? parseAmount(fixed.trim(), accountCurrency) : null;
  const settlement = useFixed
    ? actual === null
      ? null
      : credit
        ? actual
        : -actual
    : signed === null
      ? null
      : accountValue(signed, currency, accountCurrency, quote);
  const invalidRate = signed !== null && !!quote && settlement === null;
  const error =
    useFixed && (actual === null || actual < 0n)
      ? "Enter the actual amount in account currency without a minus sign."
      : !label.trim()
        ? "Enter a description."
        : signed === null
          ? "Enter a positive " +
            currency +
            " amount " +
            (digits
              ? "with up to " + digits + " decimal places."
              : "in whole units.")
          : invalidRate
            ? "Use a positive " +
              accountCurrency +
              " rate with up to 8 decimal places."
            : null;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    if (error || signed === null) return;
    const parsed = transactionSchema.safeParse({
      id: row?.id ?? crypto.randomUUID(),
      date,
      label,
      kind,
      status,
      currency,
      amount: signed,
      transferCandidate: unmatched || undefined,
      settlement: useFixed ? settlement : undefined,
      rate: useFixed ? undefined : quote,
      quote:
        !useFixed &&
        !overridden &&
        row?.rate === quote &&
        row?.currency === currency &&
        row.date === date
          ? row.quote
          : undefined,
      source: row?.source ?? "Manual entry",
    });
    if (!parsed.success) return;
    onSave(
      row
        ? rows.map((entry) => (entry.id === row.id ? parsed.data : entry))
        : [...rows, parsed.data],
    );
  }
  return (
    <>
      <DialogHeader className="shrink-0 pr-12">
        <DialogTitle>
          {row ? "Edit transaction" : "Add transaction"}
        </DialogTitle>
        <DialogDescription className="wrap-anywhere">
          {accountName} · {accountCurrency} account ·{" "}
          {row?.source ?? "Manual entry"}
        </DialogDescription>
      </DialogHeader>
      <form className="flex min-h-0 flex-col" onSubmit={submit}>
        <div className="space-y-4 overflow-y-auto overscroll-contain px-5 pb-5 sm:px-6 [&_[data-slot=label]]:text-[13px] [&_[data-slot=label]]:font-medium max-sm:[&_button]:min-h-10 max-sm:[&_input]:min-h-10">
          <div className="grid gap-2">
            <Label htmlFor="transaction-label">Description</Label>
            <Input
              id="transaction-label"
              placeholder="Client payment, rent, software…"
              autoComplete="off"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              maxLength={80}
              required
              aria-invalid={submitted && !label.trim()}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid min-w-0 gap-2">
              <span className="text-[13px] font-medium">Type</span>
              <ChoiceSelect
                label="Type"
                items={types}
                value={kind}
                onChange={setKind}
              />
            </div>
            <div className="grid min-w-0 gap-2">
              <span className="text-[13px] font-medium">Status</span>
              <ChoiceSelect
                label="Status"
                items={statuses}
                value={status}
                onChange={setStatus}
              />
            </div>
            <div className="col-span-2 grid min-w-0 gap-2 sm:col-span-1">
              <Label htmlFor="transaction-date">Date</Label>
              <Input
                nativeInput
                id="transaction-date"
                type="date"
                required
                min="1900-01-01"
                max="2199-12-31"
                value={date}
                onChange={(e) => {
                  setDate(e.target.value);
                  setRate("");
                  setFixed("");
                }}
              />
            </div>
            <div className="col-span-2 grid min-w-0 grid-cols-[minmax(0,1fr)_7rem] gap-3 sm:col-span-1">
              <div className="grid min-w-0 gap-2">
                <Label htmlFor="transaction-amount">Amount</Label>
                <InputGroup>
                  <InputGroupAddon aria-hidden>
                    {credit ? "+" : "−"}
                  </InputGroupAddon>
                  <InputGroupInput
                    id="transaction-amount"
                    value={amount}
                    inputMode={digits ? "decimal" : "numeric"}
                    required
                    placeholder={digits ? "0." + "0".repeat(digits) : "0"}
                    aria-invalid={submitted && signed === null}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </InputGroup>
              </div>
              <div className="grid min-w-0 gap-2">
                <span className="text-[13px] font-medium">Currency</span>
                <CurrencyPicker
                  value={currency}
                  onChange={(code) => {
                    if (code !== currency) {
                      setCurrency(code);
                      setRate("");
                      setFixed("");
                    }
                  }}
                />
              </div>
            </div>
          </div>
          {row?.transferCandidate && (
            <label className="flex gap-2 text-sm">
              <Checkbox
                checked={unmatched}
                onCheckedChange={(value) => setUnmatched(!!value)}
              />
              Keep as an unmatched transfer
            </label>
          )}
          <SettingsGroup className="text-sm">
            {foreign && status === "settled" && (
              <div className="grid gap-2 p-3 sm:grid-cols-2 sm:items-center">
                <div>
                  <Label htmlFor="transaction-settlement">
                    Actual amount in {accountCurrency}
                  </Label>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Optional. Use the amount on your statement, including any
                    fees. This replaces the rate.
                  </p>
                </div>
                <Input
                  id="transaction-settlement"
                  inputMode="decimal"
                  placeholder="Use rate"
                  value={fixed}
                  onChange={(e) => setFixed(e.target.value)}
                />
              </div>
            )}
            {foreign && (
              <div className="grid gap-2 p-3 sm:grid-cols-2 sm:items-center">
                <div>
                  <Label htmlFor="transaction-rate">
                    {accountCurrency} per {currency}
                  </Label>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {status === "planned" ? "Assumed rate" : "Settlement rate"}{" "}
                    for this payment.{" "}
                    {row?.quote && !overridden && rate === row.rate && (
                      <>Frankfurter · {row.quote.observed}. Edit to override.</>
                    )}
                  </p>
                </div>
                <Input
                  disabled={useFixed}
                  id="transaction-rate"
                  value={rate}
                  inputMode="decimal"
                  autoComplete="off"
                  aria-invalid={submitted && invalidRate}
                  onChange={(e) => {
                    setOverridden(true);
                    setRate(e.target.value);
                  }}
                  placeholder="Enter rate"
                />
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 bg-muted/30 px-3 py-2.5">
              <span className="text-[13px] text-muted-foreground">
                {status === "planned" ? "Projected" : "Settled"}{" "}
                {credit ? "credit" : "debit"}
              </span>
              <span
                aria-live="polite"
                className={
                  "text-lg font-semibold tracking-tight tabular-nums wrap-anywhere" +
                  (settlement !== null && settlement > 0n
                    ? " text-success-foreground"
                    : "")
                }
              >
                {settlement === null
                  ? foreign && signed !== null && !quote && !useFixed
                    ? "Rate needed"
                    : "—"
                  : (settlement > 0n ? "+" : "") +
                    accountLabel(settlement, accountCurrency)}
              </span>
            </div>
          </SettingsGroup>
          {foreign && !useFixed && !quote && (
            <Alert variant="warning" size="compact" role="status">
              <CircleAlert />
              <AlertDescription>
                You can save this entry now. The forecast needs a rate to
                calculate balances.
              </AlertDescription>
            </Alert>
          )}
          {kind === "subscription" && (
            <p className="text-xs text-muted-foreground">
              This records one charge. Add each renewal on its own date.
            </p>
          )}
          {submitted && error && (
            <Alert variant="error" size="compact">
              <CircleAlert />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
        </div>
        <DialogFooter className="shrink-0 max-sm:flex-row max-sm:flex-wrap max-sm:px-5 max-sm:py-3 max-sm:[&_button]:h-11 max-sm:[&_button]:text-sm">
          {row && (
            <Button
              variant="destructive-outline"
              className="max-sm:order-last max-sm:basis-full sm:mr-auto"
              onClick={() => setDeleting(true)}
            >
              <Trash2 /> Delete transaction
            </Button>
          )}
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" className="max-sm:grow">
            Save transaction
          </Button>
        </DialogFooter>
      </form>
      {row && (
        <AlertDialog open={deleting} onOpenChange={setDeleting}>
          <AlertDialogPopup>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete transaction?</AlertDialogTitle>
              <AlertDialogDescription>
                Remove “{row.label}” for{" "}
                {formatAmount(row.amount, row.currency)} on{" "}
                {dateLabel(dayNumber(row.date), true)} and recalculate saved
                decisions.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogAction
                variant="outline"
                onClick={() => setDeleting(false)}
              >
                Cancel
              </AlertDialogAction>
              <Button
                variant="destructive"
                onClick={() =>
                  onSave(rows.filter((entry) => entry.id !== row.id))
                }
              >
                Delete
              </Button>
            </AlertDialogFooter>
          </AlertDialogPopup>
        </AlertDialog>
      )}
    </>
  );
}
