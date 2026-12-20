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
  LockKeyhole,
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
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@/shell/components/ui/alert";
import { SettingsGroup } from "@/shell/components/settings/SettingsGroup";
import { useWork } from "./context";
import { useVault } from "./vault";
import { isVault, openVault, vaultAvailable } from "@/lib/vault-crypto";
import {
  parseTemplate,
  templateText,
  templateLimit,
  type Template,
} from "../lib/history";
import { layoutSummary } from "../lib/layout-summary";
import {
  backupText,
  readBackup,
  maxBackupBytes,
  shareSummary,
  startFromTemplate,
} from "../lib/library";
import { allWorkspaceAccounts } from "../lib/workspaces";
import { deviceShare } from "@/lib/transport";
import { type Store } from "../lib/tools";

function download(
  text: string,
  file: string,
  report: (message: string) => void = (message) => window.alert(message),
) {
  const native = deviceShare(file, text);
  if (native) {
    return native.catch(() =>
      report("The export was cancelled or could not be shared."),
    );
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
  onRestore?: (store: Store) => Promise<boolean>;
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
  disabled = reading,
  onFile,
}: {
  id: string;
  label: string;
  reading: boolean;
  disabled?: boolean;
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
        if (disabled || !event.dataTransfer.types.includes("Files")) return;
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
        if (file && !disabled) void onFile(file);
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
        disabled={disabled}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file && !disabled) void onFile(file);
        }}
      />
      <Button
        type="button"
        size="sm"
        variant="outline"
        aria-describedby={id + "-hint"}
        disabled={disabled}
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

const encryptedBackup = "daykeel-encrypted-backup";
// Base64 expands the encrypted payload. Allow room for the tag, header and
// JSON wrapper, then enforce the original limit on the decoded UTF-8 bytes.
const maxEncryptedBytes = Math.ceil(maxBackupBytes / 3) * 4 + 4096;
const invalidBackup =
  "Choose a valid Daykeel backup with up to 8 MB of workspace data. No data was changed.";

function Backup({ onCommit, onRestore, onClose }: Props) {
  const { book } = useWork();
  const { enabled, encryptBackup } = useVault();
  const password = useRef<HTMLInputElement>(null);
  const [envelope, setEnvelope] = useState("");
  const [candidate, setCandidate] = useState<Store | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<
    "export" | "read" | "unlock" | "restore" | null
  >(null);
  const list = candidate ? allWorkspaceAccounts(candidate) : [];

  function reset() {
    if (password.current) password.current.value = "";
    setError("");
    setCandidate(null);
    setEnvelope("");
  }

  async function exportBackup() {
    if (busy) return;
    setError("");
    setBusy("export");
    try {
      const plain = backupText(book);
      if (new Blob([plain]).size > maxBackupBytes) {
        setError(
          "This backup exceeds the 8 MB workspace limit. No file was created.",
        );
        return;
      }
      if (enabled) {
        const data = await encryptBackup(plain);
        if (!isVault(data)) throw Error();
        await download(
          JSON.stringify({ format: encryptedBackup, version: 1, data }),
          "daykeel-encrypted-backup.json",
          setError,
        );
      } else {
        await download(plain, "daykeel-backup.json", setError);
      }
    } catch {
      setError("Couldn’t export your backup. Try again.");
    } finally {
      setBusy(null);
    }
  }

  function review(plain: string) {
    const next = new Blob([plain]).size <= maxBackupBytes && readBackup(plain);
    if (!next) {
      setEnvelope("");
      setError(invalidBackup);
      return;
    }
    setCandidate(next);
  }

  async function choose(file: File) {
    if (busy) return;
    reset();
    setBusy("read");
    try {
      if (file.size > maxEncryptedBytes) throw Error();
      const raw = await file.text();
      // Only accept the portable backup format, never a local vault snapshot.
      const fileData = JSON.parse(raw);
      if (fileData?.format === encryptedBackup) {
        if (
          fileData.version !== 1 ||
          typeof fileData.data !== "string" ||
          !isVault(fileData.data)
        )
          throw Error();
        if (!vaultAvailable()) {
          setError(
            "This browser can’t unlock backups here. Open Daykeel on localhost or HTTPS.",
          );
          return;
        }
        setEnvelope(fileData.data);
      } else {
        if (file.size > maxBackupBytes) throw Error();
        review(raw);
      }
    } catch {
      setError(invalidBackup);
    } finally {
      setBusy(null);
    }
  }

  async function unlock() {
    const field = password.current;
    if (busy || !field?.value) return;
    const secret = field.value;
    field.value = "";
    setBusy("unlock");
    setError("");
    try {
      const { plaintext } = await openVault(envelope, secret);
      review(plaintext);
    } catch {
      setError(
        "Couldn’t unlock this backup. Check the password or file and try again.",
      );
      field.focus();
    } finally {
      setBusy(null);
    }
  }

  async function restore() {
    if (busy || !candidate) return;
    setBusy("restore");
    setError("");
    try {
      const restored = onRestore
        ? await onRestore(candidate)
        : onCommit(candidate, true);
      if (!restored) throw Error();
      onClose();
    } catch {
      setError("Couldn’t restore the backup. Your existing data is unchanged.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <SettingsGroup>
        <div className="space-y-1 px-3 py-2.5">
          <h3 className="font-medium">
            {enabled ? "Encrypted backup" : "Keep your backup private"}
          </h3>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {enabled
              ? "Keep your current vault password. You’ll need it to open this backup, even if you change your password later."
              : "This JSON file stores your data in plain text."}{" "}
            It includes all workspaces, accounts, statements, decisions,
            templates and notes. It excludes provider credentials and device
            preferences.
          </p>
        </div>
        <div className="flex justify-end px-3 py-2.5">
          <Button
            variant={candidate ? "outline" : "default"}
            size="sm"
            onClick={exportBackup}
            disabled={!!busy}
          >
            {enabled ? <LockKeyhole /> : <Download />}
            Export workspace backup
          </Button>
        </div>
      </SettingsGroup>
      <div className="space-y-2">
        <JsonFilePicker
          id="backup-file"
          label="Restore from a backup"
          reading={busy === "read"}
          disabled={!!busy}
          onFile={choose}
        />
        {envelope && !candidate && (
          <form
            className="grid gap-2 pt-2"
            onSubmit={(event) => {
              event.preventDefault();
              void unlock();
            }}
          >
            <Label htmlFor="backup-password">Backup password</Label>
            <p id="backup-hint" className="text-xs text-muted-foreground">
              Enter the vault password you used when you exported this file.
              You’ll review the workspaces before restoring.
            </p>
            <Input
              nativeInput
              autoFocus
              id="backup-password"
              ref={password}
              type="password"
              autoComplete="off"
              aria-describedby="backup-hint"
              required
              readOnly={!!busy}
            />
            <div className="flex flex-wrap justify-end gap-2 max-sm:*:grow">
              <Button
                variant="outline"
                size="sm"
                type="button"
                onClick={reset}
                disabled={!!busy}
              >
                Cancel
              </Button>
              <Button size="sm" type="submit" disabled={!!busy}>
                {busy === "unlock" ? "Unlocking…" : "Unlock backup"}
              </Button>
            </div>
          </form>
        )}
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
            {envelope && !enabled && (
              <Alert variant="warning" size="compact" role="alert">
                <AlertTitle>Vault is off</AlertTitle>
                <AlertDescription>
                  This device will store your restored workspaces in plain text.
                  Cancel and turn on the vault first to keep them encrypted.
                </AlertDescription>
              </Alert>
            )}
            <p>
              {3 + (candidate.otherWorkspaces?.length ?? 0)} workspaces ·{" "}
              {list.length} account{list.length === 1 ? "" : "s"} ·{" "}
              {list.reduce((sum, w) => sum + w.ledger.transactions.length, 0)}{" "}
              transactions ·{" "}
              {[...list, candidate.Studio, candidate.Household].reduce(
                (sum, w) => sum + w.tools.length,
                0,
              )}{" "}
              decisions
            </p>
            <p className="text-xs text-muted-foreground">
              {enabled &&
                "Your current vault password will protect the restored workspaces. "}
              This replaces the ledger and reconciliation history too. Automatic
              rate updates will be off. You can undo the restore during this
              session.
            </p>
          </div>
          <div className="flex flex-wrap justify-end gap-2 p-3 max-sm:*:grow">
            <Button
              variant="outline"
              size="sm"
              onClick={reset}
              disabled={!!busy}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={!!busy}
              onClick={restore}
            >
              {busy === "restore" ? "Restoring…" : "Restore all workspaces"}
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
            {code && layoutSummary(code, focus).full}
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
            book.activeWorkspace
              ? "Import a template"
              : personal
                ? "Import a Personal template"
                : "Import a sample template"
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
                    {layoutSummary(x.code, x.focus).full}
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
