/* Table, choices and empty states from apps/web/src/components/ui
 * @ 0cf50e1. Preview selector from Thesys packages/libraries/dashboard/src/
 * components/{shared/ViewSwitch,tables/Table} @ ddaec48. MIT, see LICENSE.shell and LICENSE.visuals. */
"use client";

import { deviceShare, usesDeviceShare } from "@/lib/transport";
import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  ListChecks,
  Table2,
  Upload,
} from "lucide-react";
import { ViewSwitch } from "@/visuals/charts/ViewSwitch";
import { useMediaQuery } from "@/shell/hooks/useMediaQuery";
import { SettingsGroup } from "@/shell/components/settings/SettingsGroup";
import { Alert, AlertDescription } from "@/shell/components/ui/alert";
import { Button } from "@/shell/components/ui/button";
import { Checkbox } from "@/shell/components/ui/checkbox";
import { ChoiceSelect } from "@/shell/components/ui/choices";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@/shell/components/ui/collapsible";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shell/components/ui/empty";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shell/components/ui/table";
import {
  csvByteLimit,
  debitAndCredit,
  parseCsv,
  previewCsv,
  suggestMapping,
  type CsvField,
  type CsvFile,
  type CsvMapping,
} from "../lib/csv";
import { accountValue, formatAmount } from "../lib/currencies";
import { dateLabel, dayNumber, type Transaction } from "../lib/transactions";
import { TransactionStatus } from "./transactions";
import { CurrencyPicker } from "./currency-picker";

type Props = {
  accountCurrency?: string;
  existing: Transaction[];
  onImport: (rows: Transaction[]) => void;
  onCancel: () => void;
};

export function CsvImport(props: Props) {
  const picker = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<CsvFile>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function load(selected?: File) {
    setError("");
    setBusy(true);
    try {
      let text: string;
      if (selected) {
        if (selected.size > csvByteLimit)
          throw Error("Choose a CSV up to 1 MB.");
        text = await selected.text();
      } else {
        const response = await fetch("/sample-transactions.csv");
        if (!response.ok)
          throw Error(
            "Couldn’t load the sample. Choose your own file to continue.",
          );
        text = await response.text();
      }
      setFile(parseCsv(text, selected?.name ?? "sample-transactions.csv"));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn’t read the file.");
    } finally {
      setBusy(false);
    }
  }
  if (file)
    return (
      <Review
        key={props.accountCurrency}
        {...props}
        file={file}
        replace={() => setFile(undefined)}
      />
    );
  return (
    <div
      className="space-y-3"
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        const selected = event.dataTransfer.files[0];
        if (!busy && selected) void load(selected);
      }}
    >
      <input
        type="file"
        ref={picker}
        aria-label="CSV file"
        hidden
        accept=".csv,.tsv,text/csv,text/tab-separated-values"
        onChange={(event) => {
          const selected = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (selected) void load(selected);
        }}
      />
      <Empty
        size="compact"
        className="min-h-0 rounded-xl border border-dashed border-border bg-card/40"
      >
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <FileSpreadsheet />
          </EmptyMedia>
          <EmptyTitle>Bring in transactions</EmptyTitle>
          <EmptyDescription>
            Include column headers, dates, descriptions and signed amounts.
            Separate debit and credit columns work too.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent className="gap-2">
          <div className="flex flex-wrap items-center justify-center gap-2 max-sm:w-full max-sm:[&_button]:grow max-sm:[&_button]:text-sm">
            <Button
              size="sm-touch"
              disabled={busy}
              onClick={() => picker.current?.click()}
            >
              <Upload />
              {busy ? "Reading…" : "Choose CSV"}
            </Button>
            <Button
              size="sm-touch"
              variant="outline"
              disabled={busy}
              onClick={() => void load()}
            >
              Try sample CSV
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            <span className="hidden sm:pointer-fine:inline">
              Drop a file here ·{" "}
            </span>
            CSV or TSV · UTF-8 · 1 MB · Up to 500 rows
          </p>
        </EmptyContent>
      </Empty>
      {error && (
        <Alert size="compact" variant="error">
          <AlertTriangle />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          render={
            usesDeviceShare() ? undefined : (
              <a href="/sample-transactions.csv" download />
            )
          }
          onClick={async () => {
            if (!usesDeviceShare()) return;
            try {
              const sample = await fetch("/sample-transactions.csv");
              if (!sample.ok) throw Error();

              await deviceShare("sample-transactions.csv", await sample.text());
            } catch {
              window.alert("The sample CSV was not shared.");
            }
          }}
          variant="link"
          size="sm"
        >
          Download sample CSV
        </Button>
        <Button variant="ghost" size="sm" onClick={props.onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

const fields: Record<CsvField, [string, string]> = {
  date: ["Date", "Choose column"],
  label: ["Description", "Choose column"],
  amount: ["Amount", "Choose column"],
  debit: ["Debit", "Choose column"],
  credit: ["Credit", "Choose column"],
  currency: ["Currency", "Use default"],
  kind: ["Kind", "From sign"],
  status: ["Status", "Use default"],
  rate: ["per unit", "Enter later"],
};

function Mapping({
  file,
  mapping,
  onChange,
}: {
  file: CsvFile;
  mapping: CsvMapping;
  onChange: (m: CsvMapping) => void;
}) {
  const choices = file.headers.map((header, value) => ({
    value,
    label: value + 1 + " · " + (header || "Untitled").slice(0, 30),
  }));
  function column(key: CsvField) {
    const [caption, placeholder] = fields[key];
    const label =
      key === "rate" ? mapping.accountCurrency + " " + caption : caption;
    return (
      <div className="grid min-w-0 gap-1">
        {label}
        <ChoiceSelect
          label={label + " column"}
          items={[
            { value: -1, label: placeholder },
            ...(key === "amount"
              ? [{ value: debitAndCredit, label: "Debit + credit" }]
              : []),
            ...choices,
          ]}
          value={mapping.columns[key]}
          onChange={(value) =>
            onChange({
              ...mapping,
              columns: { ...mapping.columns, [key]: value },
            })
          }
        />
      </div>
    );
  }
  const needsCurrency = file.rows.some(
    (row) => !row.cells[mapping.columns.currency],
  );
  const needsDate = file.rows.some((row) =>
    /^\d{1,2}[/.-]\d{1,2}[/.-]\d{4}$/.test(row.cells[mapping.columns.date]),
  );
  return (
    <SettingsGroup className="text-xs text-muted-foreground [&_button]:min-w-0 [&_button]:text-foreground max-sm:[&_button]:min-h-10">
      <div className="grid grid-cols-2 gap-3 p-3 sm:grid-cols-4">
        {column("date")}
        {column("label")}
        {column("amount")}
        {column("currency")}
        {mapping.columns.amount === debitAndCredit && (
          <>
            {column("debit")}
            {column("credit")}
          </>
        )}
        {needsCurrency && (
          <div className="grid min-w-0 gap-1">
            Default currency
            <CurrencyPicker
              value={mapping.currency}
              label="Default currency"
              onChange={(currency) => onChange({ ...mapping, currency })}
            />
          </div>
        )}
        {file.rows.some((row) => !row.cells[mapping.columns.status]) && (
          <div className="grid min-w-0 gap-1">
            Default status
            <ChoiceSelect<CsvMapping["defaultStatus"]>
              label="Default status"
              value={mapping.defaultStatus}
              items={[
                { value: "planned", label: "Planned" },
                { value: "settled", label: "Settled" },
              ]}
              onChange={(defaultStatus) =>
                onChange({ ...mapping, defaultStatus })
              }
            />
          </div>
        )}
        {needsDate && (
          <div className="grid min-w-0 gap-1">
            Date order
            <ChoiceSelect<CsvMapping["dateOrder"]>
              label="Date order"
              value={mapping.dateOrder}
              onChange={(dateOrder) => onChange({ ...mapping, dateOrder })}
              items={[
                { value: "iso", label: "Choose order" },
                { value: "dmy", label: "Day first" },
                { value: "mdy", label: "Month first" },
              ]}
            />
          </div>
        )}
      </div>
      <Collapsible>
        <CollapsibleTrigger
          render={
            <Button
              variant="ghost-muted"
              size="sm"
              className="group w-full justify-start rounded-t-none px-3"
            />
          }
        >
          <ChevronDown className="transition-transform group-data-open:rotate-180" />
          More columns and formats
        </CollapsibleTrigger>
        <CollapsiblePanel>
          <div className="grid grid-cols-2 gap-3 p-3 sm:grid-cols-4">
            {column("kind")}
            {column("status")}
            {column("rate")}
            <div className="grid min-w-0 gap-1">
              Numbers
              <ChoiceSelect<CsvMapping["numbers"]>
                label="Number format"
                value={mapping.numbers}
                items={[
                  { value: "plain", label: "1234.56" },
                  { value: "dot", label: "1,234.56" },
                  { value: "comma", label: "1.234,56" },
                ]}
                onChange={(numbers) => onChange({ ...mapping, numbers })}
              />
            </div>
          </div>
        </CollapsiblePanel>
      </Collapsible>
    </SettingsGroup>
  );
}

const pageSize = 25;
function Review({
  file,
  accountCurrency = "USD",
  existing,
  replace,
  onImport,
  onCancel,
}: Props & { file: CsvFile; replace: () => void }) {
  const [mapping, setMapping] = useState(() =>
    suggestMapping(file.headers, accountCurrency),
  );
  const [view, setView] = useState<"review" | "source">("review");
  const compact = useMediaQuery("max-sm");
  const [page, setPage] = useState(0);
  // Store only explicit changes to the default (duplicates off, valid rows on).
  const [overrides, setOverrides] = useState<Record<number, boolean>>({});
  const { error, rows } = useMemo(
    () => previewCsv(file, mapping, existing),
    [file, mapping, existing],
  );
  const selected = rows.filter(
    (row) => row.transaction && (overrides[row.line] ?? !row.duplicate),
  );
  const selectedLines = new Set(selected.map((row) => row.line));
  const excluded = rows.filter((row) => row.issue).length;
  const duplicates = rows.filter((row) => row.duplicate).length;
  const missing = selected.filter((row) => row.needsRate).length;
  const [showMapping, setShowMapping] = useState(
    () => !!error || excluded > 0 || missing > 0,
  );
  // Include the selected rows across all pages, using the same conversion as
  // the ledger. A partial total could hide the impact of a missing quote.
  const net = selected.reduce<bigint | null>((sum, row) => {
    if (sum === null) return null;
    const { amount, currency, rate } = row.transaction!;
    const delta = accountValue(amount, currency, accountCurrency, rate);
    return delta === null ? null : sum + delta;
  }, 0n);
  const capacity = 500 - existing.length;
  const pages = Math.ceil(file.rows.length / pageSize);
  const start = page * pageSize;
  const source = view === "source";
  const available = rows.filter((row) => row.transaction && !row.duplicate);
  const all =
    available.length > 0 &&
    available.every((row) => selectedLines.has(row.line));
  function commit() {
    if (!selected.length || selected.length > capacity) return;
    onImport(
      selected.map((row) => ({ ...row.transaction!, id: crypto.randomUUID() })),
    );
  }
  return (
    <div className="min-w-0 space-y-3">
      <div className="flex items-center gap-2 text-xs">
        <FileSpreadsheet
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground"
        />
        <span className="truncate text-[13px] font-medium" title={file.name}>
          {file.name}
        </span>
        <span className="shrink-0 text-muted-foreground">
          {file.rows.length} {file.rows.length === 1 ? "row" : "rows"}
        </span>
        <Button
          size="xs"
          variant="outline"
          className="ml-auto max-sm:h-10"
          onClick={replace}
        >
          Change file
        </Button>
      </div>
      {file.rows.some((row) =>
        row.cells.some((cell) => /\b(transfers?|xfer|tfr)\b/i.test(cell)),
      ) && (
        <label className="flex items-start gap-2 text-xs leading-5">
          <Checkbox
            checked={!!mapping.includeTransfers}
            onCheckedChange={(value) => {
              setMapping({ ...mapping, includeTransfers: !!value });
              setPage(0);
            }}
          />
          Include transfers as unmatched entries. Link them in Accounts after
          import.
        </label>
      )}
      {compact && (
        <Button
          variant="outline"
          size="sm-touch"
          className="w-full justify-between text-sm"
          aria-expanded={showMapping}
          onClick={() => setShowMapping(!showMapping)}
        >
          Review columns and formats
          <ChevronDown className={showMapping ? "rotate-180" : ""} />
        </Button>
      )}
      {(!compact || showMapping) && (
        <Mapping
          file={file}
          mapping={mapping}
          onChange={(next) => {
            setMapping(next);
            // Never reselect a manually excluded row when a column is remapped.
            setOverrides(
              Object.fromEntries(
                Object.entries(overrides).filter(([, include]) => !include),
              ),
            );
            setPage(0);
          }}
        />
      )}
      {error && (
        <Alert size="compact" variant="warning">
          <AlertTriangle />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <div className="flex items-center justify-between gap-2 text-xs">
        <p aria-live="polite" className="text-muted-foreground">
          <span className="text-sm font-medium text-foreground">
            {source ? "Source rows" : selected.length + " selected"}
          </span>
          {duplicates > 0 &&
            " · " +
              duplicates +
              (duplicates === 1
                ? " possible duplicate"
                : " possible duplicates")}
          {excluded > 0 && " · " + excluded + " excluded"}
        </p>
        <ViewSwitch
          label="CSV preview"
          value={view}
          onChange={setView}
          options={[
            {
              value: "review",
              label: "Mapped transactions",
              icon: <ListChecks />,
            },
            { value: "source", label: "Source rows", icon: <Table2 /> },
          ]}
        />
      </div>
      <div className="@container/csv rounded-xl border border-border/60 [&_[data-slot=table-container]]:max-h-80 [&_[data-slot=table-container]]:rounded-xl">
        {source || error ? (
          <Table aria-label="Source rows">
            <TableHeader className="sticky top-0 bg-card">
              <TableRow>
                <TableHead>Line</TableHead>
                {file.headers.map((header, i) => (
                  <TableHead key={i}>
                    {i + 1} · {header}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {file.rows.slice(start, start + pageSize).map((row) => (
                <TableRow key={row.line}>
                  <TableCell className="text-muted-foreground">
                    {row.line}
                  </TableCell>
                  {row.cells.map((cell, i) => (
                    <TableCell
                      key={i}
                      className="max-w-64 whitespace-normal wrap-anywhere"
                    >
                      {cell}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <Table
            aria-label="Mapped transactions"
            className="table-fixed tabular-nums"
          >
            <TableHeader className="sticky top-0 z-10 bg-card [&_th]:h-9 [&_th]:font-normal [&_th]:text-muted-foreground">
              <TableRow>
                <TableHead className="w-10 text-center">
                  <Checkbox
                    className="after:absolute after:-inset-2"
                    aria-label="Select all new rows"
                    disabled={!available.length}
                    checked={all}
                    indeterminate={
                      !all &&
                      available.some((row) => selectedLines.has(row.line))
                    }
                    onCheckedChange={(checked) =>
                      setOverrides({
                        ...overrides,
                        ...Object.fromEntries(
                          available.map((row) => [row.line, checked]),
                        ),
                      })
                    }
                  />
                </TableHead>
                <TableHead className="hidden w-28 @min-[535px]/csv:table-cell">
                  Date
                </TableHead>
                <TableHead>Transaction</TableHead>
                <TableHead className="hidden w-24 @min-[535px]/csv:table-cell">
                  Status
                </TableHead>
                <TableHead className="w-[38%] text-right @min-[535px]/csv:w-[27%]">
                  Amount
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="@max-[535px]/csv:[&_td]:py-2">
              {rows
                .slice(start, start + pageSize)
                .map(
                  ({
                    line,
                    transaction: tx,
                    cells,
                    duplicate,
                    issue,
                    needsRate,
                  }) => (
                    <TableRow
                      key={line}
                      className="border-border/50 has-focus-visible:bg-muted/50"
                    >
                      <TableCell className="text-center">
                        <Checkbox
                          className="after:absolute after:-inset-2.5"
                          aria-label={"Include line " + line}
                          checked={selectedLines.has(line)}
                          disabled={!tx}
                          onCheckedChange={(value) =>
                            setOverrides({ ...overrides, [line]: value })
                          }
                        />
                      </TableCell>
                      {tx && (
                        <TableCell className="hidden text-muted-foreground @min-[535px]/csv:table-cell">
                          <time dateTime={tx.date}>
                            {dateLabel(dayNumber(tx.date), true)}
                          </time>
                        </TableCell>
                      )}
                      <TableCell
                        colSpan={tx ? 1 : 4}
                        className="whitespace-normal wrap-anywhere"
                      >
                        <p className="text-[13px] font-medium">
                          {tx?.label ||
                            cells[mapping.columns.label] ||
                            "Line " + line}
                        </p>
                        {tx && (
                          <p className="text-muted-foreground capitalize">
                            <span className="hidden @min-[535px]/csv:inline">
                              {tx.transferCandidate
                                ? "Unmatched transfer"
                                : tx.kind}
                            </span>
                            <span className="@min-[535px]/csv:hidden">
                              <time dateTime={tx.date}>
                                {dateLabel(dayNumber(tx.date), true)}
                              </time>{" "}
                              · {tx.status}
                              {tx.transferCandidate && " · Unmatched transfer"}
                            </span>
                          </p>
                        )}
                        {duplicate && (
                          <p className="text-warning-foreground">{duplicate}</p>
                        )}
                        {issue && (
                          <p className="text-warning-foreground">
                            Line {line} · {issue}
                          </p>
                        )}
                      </TableCell>
                      {tx && (
                        <TableCell className="hidden @min-[535px]/csv:table-cell">
                          <TransactionStatus status={tx.status} />
                        </TableCell>
                      )}
                      {tx && (
                        <TableCell className="text-right whitespace-normal tabular-nums wrap-anywhere">
                          <p
                            className={
                              "text-[13px] font-medium" +
                              (tx.amount > 0n && !tx.transferCandidate
                                ? " text-success-foreground"
                                : "")
                            }
                          >
                            {tx.amount > 0n && "+"}
                            {formatAmount(tx.amount, tx.currency)}
                          </p>
                          <p
                            className={
                              needsRate
                                ? "text-warning-foreground"
                                : "text-muted-foreground"
                            }
                          >
                            {needsRate
                              ? tx.currency + " · Rate needed"
                              : tx.rate
                                ? "1 " +
                                  tx.currency +
                                  " = " +
                                  tx.rate +
                                  " " +
                                  accountCurrency
                                : tx.currency}
                          </p>
                        </TableCell>
                      )}
                    </TableRow>
                  ),
                )}
            </TableBody>
          </Table>
        )}
      </div>
      {pages > 1 && (
        <div className="flex items-center justify-end gap-2 text-xs">
          <span>
            Page {page + 1} of {pages}
          </span>
          <Button
            aria-label="Previous page"
            disabled={page === 0}
            variant="outline"
            size="icon-xs"
            onClick={() => setPage(page - 1)}
          >
            <ChevronLeft />
          </Button>
          <Button
            aria-label="Next page"
            disabled={page === pages - 1}
            variant="outline"
            size="icon-xs"
            onClick={() => setPage(page + 1)}
          >
            <ChevronRight />
          </Button>
        </div>
      )}
      {missing > 0 && (
        <Alert size="compact" variant="warning">
          <AlertTriangle />
          <AlertDescription>
            {accountCurrency !== "USD" &&
              file.headers.some((header) => /usd/i.test(header)) &&
              "USD quotes don’t apply to this account. "}
            Enter the missing {accountCurrency}{" "}
            {missing === 1 ? "rate" : "rates"} in the ledger after import to
            unlock your forecast.
          </AlertDescription>
        </Alert>
      )}
      {selected.length > capacity && (
        <Alert size="compact" variant="error">
          <AlertTriangle />
          <AlertDescription>
            Choose up to {capacity} more transactions. This ledger holds 500.
          </AlertDescription>
        </Alert>
      )}
      <div className="sticky -bottom-5 z-20 -mx-5 -mb-5 flex flex-wrap items-center justify-end gap-2 border-t border-border bg-popover px-5 py-3 sm:rounded-b-2xl">
        <p
          aria-live="polite"
          className="mr-auto flex min-w-0 basis-full items-baseline justify-between gap-2 text-xs text-muted-foreground sm:basis-auto"
        >
          Net change
          <span className="text-right text-sm font-medium text-foreground tabular-nums wrap-anywhere">
            {!selected.length
              ? "—"
              : net === null
                ? "Rate needed"
                : (net > 0n ? "+" : "") +
                  formatAmount(net, accountCurrency) +
                  " · " +
                  accountCurrency}
          </span>
        </p>
        <Button size="sm-touch" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          size="sm-touch"
          className="max-sm:grow max-sm:text-sm"
          disabled={!selected.length || selected.length > capacity}
          onClick={commit}
        >
          Import {selected.length}{" "}
          {selected.length === 1 ? "transaction" : "transactions"}
        </Button>
      </div>
    </div>
  );
}
