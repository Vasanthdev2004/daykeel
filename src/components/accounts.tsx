/* T3 Tools Inc. settings/SettingsGroup, chat/ProposedPlanCard, DiffPanel and ui/dialog
 * @ 0cf50e1. Thesys dashboard metrics/Stat and KeyValues @ ddaec48 via Metric.
 * MIT, see LICENSE.shell and LICENSE.visuals. */
"use client";
import { useId, useState, type ReactNode } from "react";
import {
  Check,
  ChevronRight,
  CircleCheck,
  Landmark,
  Pencil,
  Plus,
  ArrowLeftRight,
  ArrowUpRight,
  TriangleAlert,
} from "lucide-react";
import {
  accountId,
  accountName,
  accounts,
  addAccount,
  renameAccount,
  replaceAccounts,
} from "@/lib/accounts";
import { amountText, formatAmount, parseAmount } from "@/lib/currencies";
import { reconcile, markReconciled, statementCurrent } from "@/lib/reconcile";
import { updateLedger } from "@/lib/tools";
import {
  dateSchema,
  dateLabel,
  dayNumber,
  settledValue,
} from "@/lib/transactions";
import {
  Dialog,
  DialogHeader,
  DialogPopup,
  DialogTitle,
  DialogDescription,
} from "@/shell/components/ui/dialog";
import { SettingsGroup } from "@/shell/components/settings/SettingsGroup";
import { Toggle, ToggleGroup } from "@/shell/components/ui/toggle-group";
import { Button } from "@/shell/components/ui/button";
import { Badge } from "@/shell/components/ui/badge";
import { Input } from "@/shell/components/ui/input";
import { Label } from "@/shell/components/ui/label";
import { Card } from "@/shell/components/ui/card";
import { useWork } from "./context";
import { CurrencyPicker } from "./currency-picker";
import { Metric } from "./personal";
import { Transfers } from "./transfers";

export type AccountView = "accounts" | "transfer" | "reconcile";

function today() {
  return new Date().toISOString().slice(0, 10);
}
function label(date: string) {
  return dateLabel(dayNumber(date), true);
}

export function AccountDialog({
  initial,
  onClose,
}: {
  initial: AccountView;
  onClose: () => void;
}) {
  const [view, setView] = useState(initial);
  const { accountName, book } = useWork();
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogPopup className="max-w-2xl">
        <DialogHeader className="shrink-0 pr-12">
          <DialogTitle>Accounts and transfers</DialogTitle>
          <DialogDescription className="truncate">
            {accountName} · {book.Personal.ledger.accountCurrency}
          </DialogDescription>
        </DialogHeader>
        <div className="px-5 pb-4 sm:px-6">
          <ToggleGroup
            aria-label="Account view"
            value={[view]}
            onValueChange={([v]) => {
              if (v === "accounts" || v === "transfer" || v === "reconcile")
                setView(v);
            }}
          >
            <Toggle value="accounts">Balances</Toggle>
            <Toggle value="transfer">Transfers</Toggle>
            <Toggle value="reconcile">Reconcile</Toggle>
          </ToggleGroup>
        </div>
        <div
          key={view + accountId(book.Personal)}
          className="min-h-0 overflow-y-auto overscroll-contain px-5 pb-6 text-sm sm:px-6"
        >
          {view === "accounts" ? (
            <AccountManager onView={setView} />
          ) : view === "transfer" ? (
            <Transfers onAccounts={() => setView("accounts")} />
          ) : (
            <Statement />
          )}
        </div>
      </DialogPopup>
    </Dialog>
  );
}

export function AccountBalances() {
  const { book, openAccounts } = useWork();
  return (
    <Card
      title="Account balances"
      badge={String(accounts(book).length)}
      actions={
        <Button size="xs" variant="outline" onClick={() => openAccounts()}>
          Manage <ArrowUpRight />
        </Button>
      }
    >
      <Balances />
    </Card>
  );
}

function Balances() {
  const { book, chooseAccount } = useWork();
  const date = today();
  const totals = new Map<string, bigint | null>();
  const list = accounts(book);
  const rows = list.map((w) => {
    const l = w.ledger,
      currency = l.accountCurrency;
    const { balance, blocked } = reconcile(l, date, 0n);
    const prev = totals.get(currency);
    totals.set(
      currency,
      balance === null || prev === null ? null : (prev ?? 0n) + balance,
    );
    const history = l.statements ?? [];
    const review = history.find((s) => !statementCurrent(l, s));
    const last = review ?? history[0];
    const active = w === book.Personal;
    const unmatched = l.transactions.filter(
      (t) => t.transferCandidate && !t.transferId,
    ).length;
    return (
      <Button
        key={accountId(w)}
        aria-current={active ? "true" : undefined}
        variant="ghost"
        size="multiline"
        className="flex w-full justify-start gap-3 px-3 py-3 text-left"
        onClick={() => chooseAccount(accountId(w))}
      >
        <Landmark className="hidden text-muted-foreground sm:inline" />
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate">{accountName(w)}</span>
            {active && (
              <Check
                aria-label="Active"
                className="size-3.5 text-success-foreground"
              />
            )}
          </span>
          <span className="block text-xs font-normal text-muted-foreground">
            {currency} ·{" "}
            {last
              ? (review ? "Review " : "Reconciled ") + label(last.date)
              : "No statement"}
            {unmatched ? " · " + unmatched + " unmatched" : ""}
          </span>
        </span>
        <span className="max-w-[45%] text-right tabular-nums wrap-anywhere">
          {balance === null ? "Rate needed" : formatAmount(balance, currency)}
          <span className="block text-xs font-normal text-muted-foreground">
            {blocked?.label ?? "Reserve " + formatAmount(l.reserve, currency)}
          </span>
        </span>
        <ChevronRight className="text-muted-foreground" />
      </Button>
    );
  });
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
        <span>Settled through {label(date)}</span>
        <span>Each reserve is separate</span>
      </div>
      <SettingsGroup>{rows}</SettingsGroup>
      {list.length > 1 && (
        <dl className="grid grid-cols-2 gap-3 px-1 sm:grid-cols-3">
          {[...totals].map(([code, total]) => (
            <Metric
              key={code}
              label={code + " total"}
              value={total === null ? "Rate needed" : formatAmount(total, code)}
            />
          ))}
        </dl>
      )}
    </div>
  );
}

function AccountManager({ onView }: { onView: (v: AccountView) => void }) {
  const { book, applyAccounts, manage } = useWork();
  const [mode, setMode] = useState<"new" | "rename" | null>(null);
  const [currency, setCurrency] = useState(
    book.Personal.ledger.accountCurrency,
  );
  const [error, setError] = useState("");
  function form(next: typeof mode) {
    setMode(next);
    setError("");
  }
  return (
    <div className="space-y-5">
      <Balances />
      {mode ? (
        <form
          key={mode}
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            const value = (key: string) => String(data.get(key) ?? "").trim();
            const opening = parseAmount(value("opening") || "0", currency),
              reserve = parseAmount(value("reserve") || "0", currency);
            if (opening === null || reserve === null || reserve < 0n) {
              setError(
                "Check the amounts and decimal places. The reserve must be zero or more.",
              );
              return;
            }
            const name = value("name");
            const next =
              mode === "new"
                ? addAccount(book, { name, currency, opening, reserve })
                : renameAccount(book, name);
            if (!next) {
              setError("Enter a unique account name.");
              return;
            }
            applyAccounts(next);
            form(null);
          }}
        >
          <h3 className="font-medium">
            {mode === "new" ? "New account" : "Rename active account"}
          </h3>
          <div className="flex items-end gap-3">
            <div className="grid min-w-0 grow gap-1.5">
              <Label htmlFor="account-name">Account name</Label>
              <Input
                id="account-name"
                name="name"
                maxLength={42}
                required
                autoFocus
                placeholder="Savings"
                defaultValue={
                  mode === "rename" ? accountName(book.Personal) : ""
                }
              />
            </div>
            {mode === "new" && (
              <div className="grid w-28 shrink-0 gap-1.5">
                <span className="text-xs">Currency</span>
                <CurrencyPicker
                  label={"Currency · " + currency}
                  value={currency}
                  onChange={setCurrency}
                />
              </div>
            )}
          </div>
          {mode === "new" && (
            <div key={currency} className="grid grid-cols-2 gap-3">
              <div className="grid min-w-0 gap-1.5">
                <Label htmlFor="account-opening">Opening balance</Label>
                <Input
                  id="account-opening"
                  inputMode="decimal"
                  name="opening"
                  placeholder="0"
                />
              </div>
              <div className="grid min-w-0 gap-1.5">
                <Label htmlFor="account-reserve">Reserve</Label>
                <Input
                  id="account-reserve"
                  inputMode="decimal"
                  name="reserve"
                  placeholder="0"
                />
              </div>
            </div>
          )}
          {error && (
            <p role="alert" className="text-warning-foreground">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => form(null)}>
              Cancel
            </Button>
            <Button type="submit">
              {mode === "new" ? "Create account" : "Save name"}
            </Button>
          </div>
        </form>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={accounts(book).length >= 8}
              onClick={() => form("new")}
            >
              <Plus />
              Add account
            </Button>
            <Button size="sm" variant="outline" onClick={() => form("rename")}>
              <Pencil />
              Rename
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => onView("transfer")}
            >
              <ArrowLeftRight />
              Transfer
            </Button>
            <Button
              size="sm"
              variant="ghost-muted"
              onClick={() => manage("import")}
            >
              Import CSV
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Select an account to view its decisions or import transactions.
            Balances are grouped by currency. Only a recorded transfer moves
            cash between accounts.
          </p>
        </>
      )}
    </div>
  );
}

export function StatementCheck() {
  const { accountName } = useWork();
  return (
    <Card title="Statement check" badge={accountName}>
      <Statement />
    </Card>
  );
}

function Statement() {
  const { book, l, manage, applyAccounts } = useWork();
  const [date, setDate] = useState(today);
  const [text, setText] = useState("");
  const id = useId();
  const currency = l.accountCurrency;
  const amount = parseAmount(text.trim(), currency);
  const result = reconcile(l, date, amount ?? 0n);
  const money = (n: bigint) => formatAmount(n, currency);
  const saved = l.statements ?? [];
  const validDate = dateSchema.safeParse(date).success;
  const rows = l.transactions
    .filter((row) => validDate && row.date <= date)
    .sort((a, b) => b.date.localeCompare(a.date));
  const planned = rows.filter((row) => row.status === "planned");
  const fixed = rows.filter(
    (row) =>
      row.status === "settled" &&
      row.currency !== currency &&
      row.settlement === undefined,
  );
  const savedHere = saved.some(
    (s) => s.date === date && s.closing === amount && statementCurrent(l, s),
  );
  function change(txId: string) {
    const w = updateLedger(book.Personal, {
      transactions: l.transactions.map((row) =>
        row.id === txId ? { ...row, status: "settled" as const } : row,
      ),
    });
    applyAccounts(replaceAccounts(book, [w]));
  }
  function section(title: string, children: ReactNode) {
    return (
      <div className="space-y-2">
        <h4 className="text-xs font-medium text-muted-foreground">{title}</h4>
        <SettingsGroup className="max-h-60 overflow-y-auto">
          {children}
        </SettingsGroup>
      </div>
    );
  }
  return (
    <div className="space-y-4 text-sm">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="grid min-w-0 gap-1.5">
          <Label htmlFor={id + "date"}>Statement date</Label>
          <Input
            id={id + "date"}
            type="date"
            min="1900-01-01"
            max="2199-12-31"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
        <div className="grid min-w-0 gap-1.5">
          <Label htmlFor={id + "close"}>Closing balance · {currency}</Label>
          <Input
            id={id + "close"}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Statement amount"
            inputMode="decimal"
          />
        </div>
      </div>
      <SettingsGroup>
        <dl
          className="grid grid-cols-2 gap-3 p-3 sm:grid-cols-3"
          aria-live="polite"
        >
          <Metric label="Opening" value={money(l.opening)} />
          <Metric
            label={"Ledger · " + result.count + " settled"}
            value={result.balance === null ? "—" : money(result.balance)}
          />
          <Metric
            label="Difference"
            value={
              amount === null || result.delta === null
                ? "—"
                : money(result.delta)
            }
          />
        </dl>
        <div className="flex flex-wrap items-center justify-between gap-3 p-3">
          <div
            className="min-w-0 flex-1 basis-48 text-xs text-muted-foreground"
            role="status"
          >
            {!validDate ? (
              "Enter a valid statement date."
            ) : result.blocked ? (
              <Button
                variant="link"
                size="xs"
                onClick={() => manage(result.blocked!.id)}
              >
                Rate needed for {result.blocked.label}
              </Button>
            ) : amount === null ? (
              text ? (
                "Check the amount and decimal places."
              ) : (
                "Only settled transactions count. Planned payments and scenarios are excluded."
              )
            ) : savedHere ? (
              <span className="flex items-center gap-2 text-success-foreground">
                <CircleCheck size={15} />
                Reconciled
              </span>
            ) : result.exact ? (
              "Balances match. Confirm to save this statement."
            ) : (
              "Statement minus ledger. Check omitted entries, amounts and posting dates."
            )}
          </div>
          <Button
            size="sm"
            disabled={amount === null || !result.exact || savedHere}
            onClick={() => {
              const w =
                amount !== null && markReconciled(book.Personal, date, amount);
              if (w) applyAccounts(replaceAccounts(book, [w]));
            }}
          >
            <Check />
            Mark reconciled
          </Button>
        </div>
      </SettingsGroup>
      {!!fixed.length && (
        <p className="text-xs text-muted-foreground">
          Confirm the {fixed.length} foreign conversion
          {fixed.length === 1 ? "" : "s"} against your statement. Reconciliation
          fixes the converted amounts.
        </p>
      )}
      {!!planned.length &&
        section(
          "Planned through this date · excluded",
          planned.map((row) => (
            <div className="flex flex-wrap items-center gap-2 p-3" key={row.id}>
              <span className="min-w-0 flex-1">
                <span className="block truncate">{row.label}</span>
                <span className="text-xs text-muted-foreground">
                  {row.date} · {formatAmount(row.amount, row.currency)}
                </span>
              </span>
              <Button
                variant="outline"
                size="xs"
                onClick={() =>
                  row.transferId ? manage(row.id) : change(row.id)
                }
              >
                {row.transferId ? "Review transfer" : "Mark settled"}
              </Button>
            </div>
          )),
        )}
      {!!result.count && (
        <details className="text-xs">
          <summary className="cursor-pointer py-1 text-muted-foreground">
            View settled entries ({result.count})
          </summary>
          <SettingsGroup className="mt-2 max-h-60 overflow-y-auto">
            {rows
              .filter((row) => row.status === "settled")
              .map((row) => {
                const value = settledValue(row, currency);
                return (
                  <Button
                    key={row.id}
                    variant="ghost"
                    size="multiline"
                    className="w-full justify-between gap-2 px-3 py-2 text-left text-xs"
                    onClick={() => manage(row.id)}
                  >
                    <span className="min-w-0">
                      <span className="block truncate">{row.label}</span>
                      <span className="text-muted-foreground">
                        {row.date} · {formatAmount(row.amount, row.currency)}
                      </span>
                    </span>
                    <span>{value === null ? "Rate needed" : money(value)}</span>
                    <ChevronRight />
                  </Button>
                );
              })}
          </SettingsGroup>
        </details>
      )}
      {!!saved.length &&
        section(
          "Saved statements",
          saved.map((s) => {
            const current = statementCurrent(l, s);
            return (
              <Button
                key={s.date}
                size="multiline"
                variant="ghost"
                className="flex w-full flex-wrap justify-start gap-2 p-3 text-left"
                onClick={() => {
                  setDate(s.date);
                  setText(amountText(s.closing, currency));
                }}
              >
                {current ? (
                  <CircleCheck className="text-success-foreground" />
                ) : (
                  <TriangleAlert className="text-warning-foreground" />
                )}
                <span>{label(s.date)}</span>
                <Badge variant={current ? "secondary" : "warning"}>
                  {current ? "Reconciled" : "Needs review"}
                </Badge>
                <span className="ml-auto tabular-nums">{money(s.closing)}</span>
              </Button>
            );
          }),
        )}
    </div>
  );
}
