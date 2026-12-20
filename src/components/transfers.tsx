/* Account controls adapted from T3 Tools Inc. settings/SettingsGroup, ui/toggle-group and
 * usage/UsagePriceOverrides @ 0cf50e1. MIT, see LICENSE.shell. */
"use client";
import { useState, useMemo } from "react";
import { ArrowRight, ArrowLeftRight, Link2, Unlink, Plus } from "lucide-react";
import { accountId, accountName, accounts } from "@/lib/accounts";
import { formatAmount, parseAmount } from "@/lib/currencies";
import {
  createTransfer,
  matchTransfer,
  transferCandidates,
  settleTransfer,
  unlinkTransfer,
} from "@/lib/reconcile";
import { settledValue, type Transaction } from "@/lib/transactions";
import type { Store, Workspace } from "@/lib/tools";
import { Badge } from "@/shell/components/ui/badge";
import { Toggle, ToggleGroup } from "@/shell/components/ui/toggle-group";
import { Button } from "@/shell/components/ui/button";
import { ChoiceSelect } from "@/shell/components/ui/choices";
import { SettingsGroup } from "@/shell/components/settings/SettingsGroup";
import { Label } from "@/shell/components/ui/label";
import { Input } from "@/shell/components/ui/input";
import { useWork } from "./context";

function posting(w: Workspace, row: Transaction) {
  const c = w.ledger.accountCurrency,
    v = settledValue(row, c);
  return (
    (v === null ? "Rate needed" : formatAmount(v, c)) +
    " · " +
    row.date +
    " · " +
    row.label
  );
}
function options(w: Workspace) {
  return w.ledger.transactions
    .filter(
      (row) =>
        !row.transferId &&
        row.status === "settled" &&
        (row.currency === w.ledger.accountCurrency ||
          row.settlement !== undefined),
    )
    .sort(
      (a, b) =>
        Number(!!b.transferCandidate) - Number(!!a.transferCandidate) ||
        b.date.localeCompare(a.date),
    )
    .map((row) => ({ value: row.id, label: posting(w, row) }));
}

export function Transfers({ onAccounts }: { onAccounts: () => void }) {
  const { book, applyAccounts, manage } = useWork();
  const other = accounts(book).slice(1);
  const from = book.Personal;
  const links = from.ledger.transactions
    .filter((row) => row.transferId)
    .sort((a, b) => b.date.localeCompare(a.date));
  const suggestions = useMemo(() => transferCandidates(book, 6), [book]);
  const [match, setMatch] = useState(!!suggestions.length);
  const [target, setTarget] = useState(() =>
    suggestions[0]
      ? accountId(suggestions[0].other)
      : other[0]
        ? accountId(other[0])
        : "",
  );
  const [first, setFirst] = useState(suggestions[0]?.row.id ?? "");
  const [second, setSecond] = useState(suggestions[0]?.peer.id ?? "");
  const [message, setMessage] = useState("");
  const dest = other.find((w) => accountId(w) === target) ?? other[0];
  const unmatched = from.ledger.transactions.filter(
    (row) => row.transferCandidate && !row.transferId,
  );
  function apply(next: Store | null, success: string) {
    if (!next) {
      setMessage(
        "Check both entries, accounts and dates. Same-currency amounts must match and each account can hold up to 500 entries.",
      );
      return false;
    }
    if (!applyAccounts(next)) return false;
    setMessage(success);
    setFirst("");
    setSecond("");
    return true;
  }
  if (!dest)
    return (
      <div className="grid justify-items-start gap-4">
        <p className="text-muted-foreground">
          Add a second account to record a transfer or link two statement
          entries.
        </p>
        <Button size="sm" onClick={onAccounts}>
          <Plus />
          Go to balances
        </Button>
      </div>
    );
  const a = from.ledger.accountCurrency,
    b = dest.ledger.accountCurrency;
  const left = options(from),
    right = options(dest);
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="@container/transfer space-y-4">
      <ToggleGroup
        variant="default"
        size="sm"
        className="max-sm:w-full max-sm:*:min-h-10 max-sm:*:flex-1 max-sm:*:px-1.5"
        aria-label="Transfer method"
        value={[match ? "match" : "new"]}
        onValueChange={([method]) => {
          if (!method) return;
          setMatch(method === "match");
          setMessage("");
        }}
      >
        <Toggle value="new" className="px-2.5 text-sm">
          <Plus className="max-[365px]:hidden" />
          New transfer
        </Toggle>
        <Toggle value="match" className="px-2.5 text-sm">
          <Link2 className="max-[365px]:hidden" />
          Match entries
        </Toggle>
      </ToggleGroup>
      <div className="grid grid-cols-[fit-content(41%)_auto_minmax(0,1fr)] items-center gap-2">
        <span
          className="flex min-w-0 items-center gap-1 font-medium"
          title={accountName(from) + " · " + a}
        >
          <span className="truncate">{accountName(from)}</span>
          <span className="shrink-0 font-normal text-muted-foreground">
            · {a}
          </span>
        </span>
        {match ? <ArrowLeftRight size={15} /> : <ArrowRight size={15} />}
        <div className="min-w-0 [&_[data-slot=select-trigger]]:text-sm">
          <ChoiceSelect
            label="Other account"
            items={other.map((w) => ({
              value: accountId(w),
              label: w.ledger.accountCurrency + " · " + accountName(w),
            }))}
            value={accountId(dest)}
            onChange={(id) => {
              setTarget(id);
              setSecond("");
              setMessage("");
            }}
          />
        </div>
      </div>
      {match ? (
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">
            Link opposite settled amounts without creating new entries. For a
            foreign payment, record the actual amount in its account first.
          </p>
          {!!suggestions.length && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">
                Possible matches within three days
              </p>
              <SettingsGroup>
                {suggestions.map(({ row, other, peer }) => (
                  <Button
                    variant="ghost"
                    size="multiline"
                    className="w-full justify-between gap-2 p-3 text-left text-xs"
                    key={row.id + accountId(other) + peer.id}
                    onClick={() => {
                      setTarget(accountId(other));
                      setFirst(row.id);
                      setSecond(peer.id);
                      setMessage("");
                    }}
                  >
                    <span className="min-w-0">
                      <span className="block truncate">
                        {posting(from, row)}
                      </span>
                      <span className="block truncate text-muted-foreground">
                        {accountName(other)} · {posting(other, peer)}
                      </span>
                    </span>
                    <span>
                      {first === row.id && second === peer.id && dest === other
                        ? "Selected"
                        : "Select"}
                    </span>
                  </Button>
                ))}
              </SettingsGroup>
            </div>
          )}
          {left.length > 0 && right.length > 0 ? (
            <div className="grid min-w-0 gap-2">
              <span className="text-xs">{accountName(from)}</span>
              <ChoiceSelect
                label="First entry"
                items={[{ value: "", label: "Choose an entry" }, ...left]}
                value={first}
                onChange={setFirst}
              />
              <span className="text-xs">{accountName(dest)}</span>
              <ChoiceSelect
                label="Matching entry"
                items={[{ value: "", label: "Choose an entry" }, ...right]}
                value={second}
                onChange={setSecond}
              />
              <Button
                className="mt-1 justify-self-end"
                size="sm"
                disabled={!first || !second}
                onClick={() =>
                  apply(
                    matchTransfer(book, first, accountId(dest), second),
                    "Entries linked. Balances are unchanged.",
                  )
                }
              >
                <Link2 />
                Link entries
              </Button>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              Both accounts need an unlinked settled entry. Select an account in
              Balances to import its statement.
            </p>
          )}
        </div>
      ) : (
        <form
          key={accountId(dest)}
          className="space-y-3 [&_[data-slot=label]]:text-xs [&_[data-slot=label]]:font-normal [&_[data-slot=label]]:text-muted-foreground"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const data = new FormData(form);
            const get = (key: string) => String(data.get(key) ?? "").trim();
            const sent = parseAmount(get("sent"), a),
              received = a === b ? sent : parseAmount(get("received"), b);
            if (
              sent === null ||
              received === null ||
              sent <= 0n ||
              received <= 0n
            ) {
              setMessage("Use positive amounts in the currencies shown.");
              return;
            }
            if (get("creditDate") < get("debitDate")) {
              setMessage("The deposit date cannot precede the withdrawal.");
              return;
            }
            const status =
              (e.nativeEvent as SubmitEvent).submitter?.getAttribute(
                "value",
              ) === "planned"
                ? "planned"
                : "settled";
            if (
              apply(
                createTransfer(book, {
                  to: accountId(dest),
                  sent,
                  received,
                  debitDate: get("debitDate"),
                  creditDate: get("creditDate"),
                  status,
                }),
                status === "settled"
                  ? "Recorded in both accounts."
                  : "Planned in both accounts.",
              )
            )
              form.reset();
          }}
        >
          <div className="grid gap-3 @min-[315px]/transfer:grid-cols-2">
            <div className="col-span-full grid min-w-0 gap-1.5 not-only:col-span-1">
              <Label htmlFor="transfer-sent">Amount sent · {a}</Label>
              <Input
                name="sent"
                id="transfer-sent"
                required
                placeholder="0"
                inputMode="decimal"
              />
            </div>
            {a !== b && (
              <div className="grid min-w-0 gap-1.5">
                <Label htmlFor="transfer-received">Amount received · {b}</Label>
                <Input
                  name="received"
                  id="transfer-received"
                  required
                  placeholder="0"
                  inputMode="decimal"
                />
              </div>
            )}
          </div>
          <div className="grid gap-3 @min-[315px]/transfer:grid-cols-2">
            <div className="grid min-w-0 gap-1.5">
              <Label htmlFor="transfer-out">Withdrawal date</Label>
              <Input
                className="text-sm tabular-nums"
                type="date"
                name="debitDate"
                id="transfer-out"
                min="1900-01-01"
                max="2199-12-31"
                defaultValue={today}
                required
              />
            </div>
            <div className="grid min-w-0 gap-1.5">
              <Label htmlFor="transfer-in">Deposit date</Label>
              <Input
                className="text-sm tabular-nums"
                type="date"
                name="creditDate"
                id="transfer-in"
                min="1900-01-01"
                max="2199-12-31"
                defaultValue={today}
                required
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            This records both entries locally. No money is sent.{" "}
            {a !== b &&
              "Use the actual debit and deposit for a settled transfer. "}
            Already recorded both? Choose Match entries.
          </p>
          <div className="flex flex-wrap justify-end gap-2 max-sm:*:h-11 max-sm:*:grow max-sm:*:text-[13px]">
            <Button type="submit" size="sm" variant="outline" value="planned">
              Plan transfer
            </Button>
            <Button type="submit" size="sm" value="settled">
              Record settled transfer
            </Button>
          </div>
        </form>
      )}
      {message && (
        <p role="status" className="text-xs">
          {message}
        </p>
      )}
      {!!links.length && (
        <div className="space-y-2">
          <h4 className="text-xs font-medium text-muted-foreground">
            Linked transfers · {links.length}
          </h4>
          <SettingsGroup>
            {links.map((row) => {
              const w = other.find((w) =>
                w.ledger.transactions.some(
                  (tx) => tx.transferId === row.transferId,
                ),
              );
              const peer = w?.ledger.transactions.find(
                (tx) => tx.transferId === row.transferId,
              );
              if (!w || !peer) return null;
              return (
                <div
                  className="flex flex-wrap items-center gap-2 p-3 text-xs tabular-nums"
                  key={row.id}
                >
                  <div className="min-w-0 flex-1 basis-full @min-[420px]/transfer:basis-48">
                    <p className="truncate font-medium">{posting(from, row)}</p>
                    <p className="truncate text-muted-foreground">
                      {posting(w, peer)}
                    </p>
                  </div>
                  {row.status === "planned" ? (
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() =>
                        apply(
                          settleTransfer(book, row.transferId!),
                          "Both entries marked settled.",
                        )
                      }
                    >
                      Settle both
                    </Button>
                  ) : (
                    <Badge size="sm" variant="success">
                      Settled
                    </Badge>
                  )}
                  <Button
                    size="xs"
                    className="ml-auto"
                    variant="ghost-muted"
                    onClick={() =>
                      apply(
                        unlinkTransfer(book, row.transferId!),
                        "Unlinked. Both entries remain in their accounts.",
                      )
                    }
                  >
                    <Unlink />
                    Unlink
                  </Button>
                </div>
              );
            })}
          </SettingsGroup>
        </div>
      )}
      {!!unmatched.length && (
        <div className="space-y-2">
          <h4 className="text-xs font-medium text-muted-foreground">
            Unmatched in {accountName(from)}
          </h4>
          <SettingsGroup>
            {unmatched.map((row) => (
              <Button
                key={row.id}
                size="multiline"
                variant="ghost"
                className="w-full justify-start p-3 text-left text-xs"
                onClick={() => manage(row.id)}
              >
                {posting(from, row)}
              </Button>
            ))}
          </SettingsGroup>
        </div>
      )}
    </div>
  );
}
