"use client";

/* Adapted from apps/web/src/components/SavedViewsMenu.tsx and settings/ThemeImportDialog.tsx
 * @ 0cf50e1. MIT, see LICENSE.shell. */
import { useRef, useState } from "react";
import {
  Download,
  Upload,
  FileJson,
  LoaderCircle,
  Copy,
  Trash2,
  BookmarkPlus,
  ArrowUpRight,
} from "lucide-react";
import {
  Dialog,
  DialogPopup,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/shell/components/ui/dialog";
import { Button } from "@/shell/components/ui/button";
import { ActionButton } from "@/shell/components/ui/action-button";
import { Input } from "@/shell/components/ui/input";
import { Label } from "@/shell/components/ui/label";
import { Switch } from "@/shell/components/ui/switch";
import { SettingsGroup } from "@/shell/components/settings/SettingsGroup";
import { useWork } from "./context";
import {
  parseTemplate,
  templateText,
  templateLimit,
  type Template,
} from "../lib/history";
import { chartLabels, seriesLabels } from "../lib/dashboard-catalog";
import type { Dataset } from "../lib/dashboard-data";
import {
  backupText,
  readBackup,
  maxBackupBytes,
  shareSummary,
  startFromTemplate,
} from "../lib/library";
import { accounts } from "../lib/accounts";
import { deviceShare } from "@/lib/transport";
import { inspectLayout, type Block } from "../lib/layout-language";
import { type Store } from "../lib/tools";

const names: Record<Block, string> = {
  verdict: "Verdict",
  change: "Changes",
  chart: "Timeline",
  options: "Options",
  split: "Split",
  price: "Price",
  counter: "Counteroffer",
  proof: "Proof",
  draft: "Draft",
  ledger: "Ledger",
  accounts: "Accounts",
  reconcile: "Statements",
  subscriptions: "Subscriptions",
  collection: "Payment timing",
  spending: "Spending",
  budget: "Budget",
  planner: "Future plans",
  history: "History",
};
function controls(code: string, focus?: Template["focus"]) {
  const parsed = inspectLayout(code);
  if (parsed?.widgets.size) {
    const labels = [...parsed.widgets.values()].map(({ name, values }) =>
      name === "Chart"
        ? seriesLabels[values[0] as Dataset] +
          " (" +
          chartLabels[values[1] as keyof typeof chartLabels] +
          ")"
        : name === "Form"
          ? "Scenario form"
          : name === "Metric"
            ? "Metrics"
            : name === "FilterBar"
              ? "Filters"
              : null,
    );
    return ["Dashboard", ...new Set(labels.filter(Boolean))].join(" · ");
  }
  return parsed?.names
    .filter((k) => k !== "change")
    .map((k) =>
      k === "planner" && focus
        ? {
            fx: "FX stress",
            leave: "Unpaid leave",
            debt: "Debt",
            hiring: "Hiring",
            savings: "Savings",
          }[focus]
        : names[k],
    )
    .join(" · ");
}
function download(text: string, file: string) {
  const native = deviceShare(file, text);
  if (native) {
    void native.catch(() =>
      window.alert("The export was cancelled or could not be shared."),
    );
    return;
  }
  const url = URL.createObjectURL(
    new Blob([text], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = file;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

type Props = {
  onCommit: (store: Store, replace?: boolean) => boolean;
  onClose: () => void;
};
export function LibraryDialog({
  mode,
  ...props
}: Props & { mode: "backup" | "templates" }) {
  const backup = mode === "backup";
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) props.onClose();
      }}
    >
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {backup ? "Backup and restore" : "Decision templates"}
          </DialogTitle>
          <DialogDescription>
            {backup
              ? "Save all workspaces or restore a previous backup."
              : "Start fresh with the same controls. Exports include only the workspace type and layout."}
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 space-y-5 overflow-y-auto px-5 pb-5 text-sm wrap-anywhere max-sm:[&_button]:min-h-10 max-sm:[&_input]:h-10">
          {backup ? <Backup {...props} /> : <Templates {...props} />}
        </div>
      </DialogPopup>
    </Dialog>
  );
}

function JsonFilePicker({
  id,
  label,
  reading,
  onFile,
}: {
  id: string;
  label: string;
  reading: boolean;
  onFile: (file: File) => Promise<void>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <div
      className={
        "flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed px-3 py-3 transition-colors " +
        (over ? "border-ring bg-accent/20" : "border-border/80 bg-muted/20")
      }
      onDragOver={(event) => {
        event.preventDefault();
        if (reading || !event.dataTransfer.types.includes("Files")) return;
        event.dataTransfer.dropEffect = "copy";
        setOver(true);
      }}
      onDragLeave={(event) => {
        if (
          event.relatedTarget instanceof Node &&
          event.currentTarget.contains(event.relatedTarget)
        )
          return;
        setOver(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        const file = event.dataTransfer.files[0];
        if (file && !reading) void onFile(file);
      }}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <FileJson
          aria-hidden
          className="hidden size-4 shrink-0 text-icon-muted sm:block"
        />
        <div>
          <Label className="text-sm font-medium" htmlFor={id}>
            {label}
          </Label>
          <p id={id + "-hint"} className="text-xs text-muted-foreground">
            <span className="pointer-coarse:hidden">Drop a JSON file here</span>
            <span className="hidden pointer-coarse:inline">
              Choose a JSON file
            </span>
          </p>
        </div>
      </div>
      <Input
        nativeInput
        className="hidden"
        id={id}
        hidden
        ref={input}
        type="file"
        accept=".json,application/json"
        disabled={reading}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void onFile(file);
        }}
      />
      <Button
        type="button"
        size="sm"
        variant="outline"
        aria-describedby={id + "-hint"}
        disabled={reading}
        onClick={() => input.current?.click()}
      >
        {reading ? (
          <LoaderCircle className="animate-spin motion-reduce:animate-none" />
        ) : (
          <Upload />
        )}
        {reading ? "Reading…" : "Choose file"}
      </Button>
    </div>
  );
}

function Backup({ onCommit, onClose }: Props) {
  const { book } = useWork();
  const [candidate, setCandidate] = useState<Store | null>(null);
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const list = candidate ? accounts(candidate) : [];
  return (
    <>
      <SettingsGroup>
        <div className="space-y-1 px-3 py-2.5">
          <h3 className="font-medium">Keep your backup private</h3>
          <p className="text-xs leading-relaxed text-muted-foreground">
            The JSON file includes accounts, statements, decisions, templates
            and notes in plain text. It excludes provider credentials and device
            preferences.
          </p>
        </div>
        <div className="flex justify-end px-3 py-2.5">
          <Button
            variant={candidate ? "outline" : "default"}
            size="sm"
            onClick={() => download(backupText(book), "daykeel-backup.json")}
          >
            <Download />
            Export workspace backup
          </Button>
        </div>
      </SettingsGroup>
      <div className="space-y-2">
        <JsonFilePicker
          id="backup-file"
          label="Restore from a backup"
          reading={reading}
          onFile={async (file) => {
            setCandidate(null);
            setError("");
            setReading(true);
            try {
              if (file.size > maxBackupBytes) throw Error();
              const next = readBackup(await file.text());
              if (!next) throw Error();
              setCandidate(next);
            } catch {
              setError(
                "Choose a valid Daykeel backup under 8 MB. No data was changed.",
              );
            } finally {
              setReading(false);
            }
          }}
        />
        {error && (
          <p role="alert" className="text-sm text-destructive-foreground">
            {error}
          </p>
        )}
      </div>
      {candidate && (
        <SettingsGroup>
          <div className="space-y-2 p-3">
            <h3 className="font-medium">
              Replace all workspaces on this device?
            </h3>
            <p>
              {list.length} personal account{list.length === 1 ? "" : "s"} ·{" "}
              {list.reduce((sum, w) => sum + w.ledger.transactions.length, 0)}{" "}
              transactions ·{" "}
              {[...list, candidate.Studio, candidate.Household].reduce(
                (sum, w) => sum + w.tools.length,
                0,
              )}{" "}
              decisions
            </p>
            <p className="text-xs text-muted-foreground">
              This replaces the ledger and reconciliation history too. Automatic
              rate updates will be off. You can undo the restore during this
              session.
            </p>
          </div>
          <div className="flex flex-wrap justify-end gap-2 p-3 max-sm:*:grow">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setError("");
                setCandidate(null);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => {
                if (onCommit(candidate, true)) onClose();
                else
                  setError(
                    "Couldn’t restore the backup. Your existing data is unchanged.",
                  );
              }}
            >
              Restore all workspaces
            </Button>
          </div>
        </SettingsGroup>
      )}
    </>
  );
}

function Templates({ onCommit, onClose }: Props) {
  const { book, l, t } = useWork();
  const personal = l.space === "Personal";
  const all = book.templates ?? [];
  const list = all.filter((x) => x.personal === personal);
  const [name, setName] = useState("");
  const [imported, setImported] =
    useState<ReturnType<typeof parseTemplate>>(null);
  const [message, setMessage] = useState("");
  const [amounts, setAmounts] = useState(false);
  const [copyStatus, setCopyStatus] = useState("");
  const [reading, setReading] = useState(false);
  const raw = templateText(t.code, personal, t.plan.personal?.planning?.focus);
  const layout = imported ?? (raw ? parseTemplate(raw, personal) : null);
  const code = layout?.code;
  const focus = layout?.focus;
  const summary = shareSummary(book, amounts);
  function startTemplate(template: Template) {
    const next = startFromTemplate(book, template);
    if (next && onCommit(next)) onClose();
  }
  return (
    <>
      <form
        className="flex min-h-0 flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (!code || !name.trim() || all.length >= 30) return;
          if (
            list.some((x) => x.name.toLowerCase() === name.trim().toLowerCase())
          ) {
            setMessage("Choose a different template name.");
            return;
          }
          if (
            onCommit({
              ...book,
              templates: [...all, { name: name.trim(), personal, code, focus }],
            })
          ) {
            setName("");
            setImported(null);
            setMessage("Template saved on this device.");
          }
        }}
      >
        <div className="flex flex-col gap-2">
          <Label htmlFor="template-name" className="text-sm font-medium">
            {imported ? "Imported layout" : "Current layout"}
          </Label>
          <p className="text-xs text-muted-foreground">
            {code && controls(code, focus)}
          </p>
          <Input
            size="sm"
            id="template-name"
            aria-label="Template name"
            placeholder="Template name"
            maxLength={42}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-end max-[355px]:grid-cols-1">
          <Button
            variant="outline"
            size="sm"
            type="button"
            disabled={!code}
            onClick={() =>
              code &&
              download(
                templateText(code, personal, focus)!,
                "daykeel-template.json",
              )
            }
          >
            <Download />
            Export template
          </Button>
          {imported && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setImported(null);
                setMessage("");
              }}
            >
              Cancel import
            </Button>
          )}
          <Button
            type="submit"
            size="sm"
            className="last:odd:col-span-full disabled:border-border/60 disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100 disabled:shadow-none"
            disabled={reading || !code || !name.trim() || all.length >= 30}
          >
            <BookmarkPlus />
            Save template
          </Button>
        </div>
        {all.length >= 30 && (
          <p>Remove a saved template to make room for another.</p>
        )}
      </form>
      <div className="space-y-2">
        <JsonFilePicker
          id="template-file"
          label={
            personal ? "Import a Personal template" : "Import a sample template"
          }
          reading={reading}
          onFile={async (file) => {
            setName("");
            setMessage("");
            setReading(true);
            try {
              const next =
                file.size <= templateLimit
                  ? parseTemplate(await file.text(), personal)
                  : null;
              setImported(next);
              setMessage(
                next
                  ? "Review the layout above and enter a name to save it."
                  : "Invalid template or different workspace type.",
              );
            } catch {
              setImported(null);
              setMessage("Unable to read this template.");
            } finally {
              setReading(false);
            }
          }}
        />
        {message && (
          <p role="status" className="text-xs text-muted-foreground">
            {message}
          </p>
        )}
      </div>
      {!!list.length && (
        <SettingsGroup>
          {list.map((x, i) => (
            <div className="flex items-center gap-1 px-1.5 py-1 pr-3" key={i}>
              <Button
                variant="ghost"
                size="multiline"
                className="min-w-0 flex-1 justify-start p-1.5 text-left"
                onClick={() => startTemplate(x)}
              >
                <span className="min-w-0">
                  <span className="block text-sm wrap-anywhere">{x.name}</span>
                  <span className="block truncate text-xs font-normal text-muted-foreground">
                    {controls(x.code, x.focus)}
                  </span>
                </span>
                <ArrowUpRight className="ml-auto shrink-0" />
              </Button>
              <ActionButton
                aria-label={"Export " + x.name}
                className="max-sm:size-10"
                onClick={() =>
                  download(
                    templateText(x.code, x.personal, x.focus)!,
                    "daykeel-template.json",
                  )
                }
              >
                <Download />
              </ActionButton>
              <ActionButton
                aria-label={"Delete " + x.name}
                className="max-sm:size-10"
                onClick={() =>
                  onCommit({ ...book, templates: all.filter((a) => a !== x) })
                }
              >
                <Trash2 />
              </ActionButton>
            </div>
          ))}
        </SettingsGroup>
      )}
      <div className="space-y-3 border-t border-border/60 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-medium">Share a summary</h3>
          <Label className="text-sm font-normal text-muted-foreground">
            Include amounts
            <Switch
              checked={amounts}
              onCheckedChange={(checked) => {
                setCopyStatus("");
                setAmounts(checked);
              }}
              aria-label="Include amounts"
            />
          </Label>
        </div>
        <p className="rounded-xl border border-border/60 bg-card/40 px-3 py-2.5 text-sm leading-relaxed tabular-nums select-text">
          {summary}
        </p>
        <Button
          variant="outline"
          className="ml-auto flex"
          size="sm"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(summary);
              setCopyStatus("Summary copied.");
            } catch {
              setCopyStatus(
                "Clipboard unavailable. Select and copy the summary text.",
              );
            }
          }}
        >
          <Copy />
          Copy summary
        </Button>
        {copyStatus && (
          <p role="status" className="text-right text-sm text-muted-foreground">
            {copyStatus}
          </p>
        )}
      </div>
    </>
  );
}
