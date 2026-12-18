"use client";

/* Saved-view form adapted from apps/web/src/components/SavedViewsMenu.tsx
 * @ 0cf50e1. MIT, see LICENSE.shell. */
import { useState } from "react";
import {
  Download,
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
import { parseTemplate, templateText, type Template } from "../lib/history";
import {
  backupText,
  readBackup,
  maxBackupBytes,
  shareSummary,
  startFromTemplate,
} from "../lib/library";
import { accounts } from "../lib/accounts";
import { inspectLayout, type Block } from "../lib/layout-language";
import { type Store } from "../lib/tools";

const names: Record<Block, string> = {
  verdict: "Verdict",
  change: "Changes",
  chart: "Timeline",
  options: "Options",
  split: "Split",
  price: "Price",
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
  return inspectLayout(code)
    ?.names.filter((k) => k !== "change")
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
              ? "A backup contains all accounts, statements, decisions, templates and notes in plain text. Store it privately. Provider credentials and device preferences are excluded."
              : "Reuse these controls with a fresh plan. The exported template contains only the workspace type and layout."}
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 space-y-5 overflow-y-auto px-5 pb-5 text-sm">
          {backup ? <Backup {...props} /> : <Templates {...props} />}
        </div>
      </DialogPopup>
    </Dialog>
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
      <Button
        variant="outline"
        size="sm"
        onClick={() => download(backupText(book), "what-if-backup.json")}
      >
        <Download />
        Export workspace backup
      </Button>
      <div className="space-y-2">
        <Label htmlFor="backup-file">Restore from a backup</Label>
        <Input
          nativeInput
          id="backup-file"
          type="file"
          accept=".json,application/json"
          disabled={reading}
          onChange={async (e) => {
            const input = e.currentTarget,
              file = input.files?.[0];
            if (!file) return;
            input.value = "";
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
                "Choose a valid What If backup under 8 MB. No data was changed.",
              );
            } finally {
              setReading(false);
            }
          }}
        />
        {error && (
          <p role="alert" className="text-destructive">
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
          <div className="flex justify-end gap-2 p-3">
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
                    "This browser could not save the backup. Your old data is unchanged.",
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
          <Label htmlFor="template-name">
            {imported ? "Imported layout" : "Current layout"}
          </Label>
          <p className="text-xs text-muted-foreground">
            {code && controls(code, focus)}
          </p>
          <Input
            id="template-name"
            aria-label="Template name"
            placeholder="Template name"
            maxLength={42}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="submit"
            size="sm"
            disabled={reading || !code || !name.trim() || all.length >= 30}
          >
            <BookmarkPlus />
            Save template
          </Button>
          <Button
            variant="outline"
            size="sm"
            type="button"
            disabled={!code}
            onClick={() =>
              code &&
              download(
                templateText(code, personal, focus)!,
                "what-if-template.json",
              )
            }
          >
            <Download />
            Export template
          </Button>
          {imported && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setImported(null);
                setMessage("");
              }}
            >
              Cancel import
            </Button>
          )}
        </div>
        {all.length >= 30 && (
          <p>Remove a saved template to make room for another.</p>
        )}
      </form>
      <div className="space-y-2">
        <Label htmlFor="template-file">
          Import {personal ? "a Personal" : "a sample"} template
        </Label>
        <Input
          nativeInput
          id="template-file"
          type="file"
          accept=".json,application/json"
          disabled={reading}
          onChange={async (e) => {
            const input = e.currentTarget,
              file = input.files?.[0];
            if (!file) return;
            input.value = "";
            setName("");
            setMessage("");
            setReading(true);
            try {
              const next =
                file.size <= 2048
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
            <div className="flex items-center gap-1 px-2 py-1" key={i}>
              <Button
                variant="ghost"
                size="multiline"
                className="min-w-0 flex-1 justify-start text-left"
                onClick={() => startTemplate(x)}
              >
                <span className="min-w-0">
                  <span className="block truncate">{x.name}</span>
                  <span className="text-xs font-normal text-muted-foreground">
                    {controls(x.code, x.focus)}
                  </span>
                </span>
                <ArrowUpRight className="ml-auto shrink-0" />
              </Button>
              <ActionButton
                aria-label={"Export " + x.name}
                onClick={() =>
                  download(
                    templateText(x.code, x.personal, x.focus)!,
                    "what-if-template.json",
                  )
                }
              >
                <Download />
              </ActionButton>
              <ActionButton
                aria-label={"Delete " + x.name}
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
      <div className="space-y-2 border-t border-border/60 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-medium">Share a summary</h3>
          <Label>
            Include amounts
            <Switch
              checked={amounts}
              onCheckedChange={setAmounts}
              aria-label="Include amounts"
            />
          </Label>
        </div>
        <p className="text-xs text-muted-foreground">{summary}</p>
        <Button
          variant="outline"
          size="sm"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(summary);
              setMessage("Summary copied.");
            } catch {
              setMessage(
                "Clipboard unavailable. Select and copy the summary text.",
              );
            }
          }}
        >
          <Copy />
          Copy summary
        </Button>
      </div>
    </>
  );
}
