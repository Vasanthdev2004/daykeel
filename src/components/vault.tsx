"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { LockKeyhole, ShieldCheck } from "lucide-react";
import { Button } from "@/shell/components/ui/button";
import { Input } from "@/shell/components/ui/input";
import { Label } from "@/shell/components/ui/label";
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyMedia,
} from "@/shell/components/ui/empty";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@/shell/components/ui/dialog";
import { vaultAvailable } from "@/lib/vault-crypto";
import { parseStore } from "@/lib/tools";
import { disconnectPhone } from "@/lib/companion";
import {
  enableVault,
  changeVaultPassword,
  encryptBackup,
  flushVault,
  lockVault,
  type LockedDraft,
  hasVault,
  lockedVault,
  unlockVault,
  unsavedVault,
  vaultSaveError,
} from "@/lib/vault-storage";

const inactivity = 15 * 60 * 1000;
const Vault = createContext({
  enabled: false,
  lock: () => {},
  activated: () => {},
  encryptBackup,
});
export const useVault = () => useContext(Vault);

function Locked({
  onOpen,
  draft,
}: {
  onOpen: () => void;
  draft?: LockedDraft;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const available = vaultAvailable();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const password = String(new FormData(form).get("password") ?? "");
    if (!password) return setError("Enter your vault password.");
    setBusy(true);
    setError("");
    try {
      await unlockVault(password, parseStore, draft);
      form.reset();
      onOpen();
    } catch {
      setError(
        "Couldn’t unlock this vault. Check the password and try again. Your saved data is unchanged.",
      );
      setBusy(false);
    }
  }
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-5 py-12 text-foreground">
      <Empty className="max-w-sm" size="compact">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <LockKeyhole aria-hidden />
          </EmptyMedia>
          <EmptyTitle role="heading" aria-level={1}>
            Daykeel is locked
          </EmptyTitle>
          <EmptyDescription>
            {available
              ? "Unlock the encrypted workspaces on this device."
              : "Web Crypto is unavailable. Open Daykeel on this device in a secure context to unlock your vault."}
          </EmptyDescription>
        </EmptyHeader>
        {draft && (
          <p role="alert" className="text-sm">
            Storage is full or unavailable. Your latest edits are encrypted in
            this window only. Unlock to save or export before closing.
          </p>
        )}
        {available && (
          <form className="grid w-full gap-4 text-left" onSubmit={submit}>
            <div className="grid gap-2">
              <Label htmlFor="vault-password">Vault password</Label>
              <Input
                id="vault-password"
                type="password"
                name="password"
                size="lg"
                autoComplete="current-password"
                autoFocus
                required
                disabled={busy}
                onChange={() => setError("")}
              />
            </div>
            {error && (
              <p role="alert" className="text-sm text-destructive-foreground">
                {error}
              </p>
            )}
            <Button type="submit" className="min-h-11" disabled={busy}>
              <LockKeyhole />
              {busy ? "Unlocking…" : "Unlock vault"}
            </Button>
          </form>
        )}
      </Empty>
    </main>
  );
}

export function VaultGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<"plain" | "locked" | "open">(() => {
    try {
      return lockedVault() ? "locked" : "plain";
    } catch {
      return "plain";
    } // WorkspaceApp already handles blocked browser storage.
  });
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState<LockedDraft>();
  const locking = useRef(false);
  const open = state === "open";
  async function lock() {
    if (!hasVault() || locking.current) return;
    locking.current = true;
    try {
      const recovery = await lockVault();
      setDraft(recovery);
      setFailed(false);
      setState("locked");
      // An empty publish invalidates the host's last plaintext snapshot.
      window.whatIfDesktop?.clearSnapshot?.();
      void window.whatIfDesktop?.stop().catch(() => {});
      disconnectPhone();
    } catch {
      setFailed(true);
    } finally {
      locking.current = false;
    }
  }
  useEffect(() => {
    if (!open && !draft) return;
    const warn = (e: BeforeUnloadEvent) => {
      if (!draft && !unsavedVault()) return;
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [open, draft]);
  useEffect(() => {
    if (!open) return;
    let deadline = Date.now() + inactivity;
    let timer: number;
    const check = () => {
      window.clearTimeout(timer);
      const left = deadline - Date.now();
      if (left <= 0) void lock();
      else timer = window.setTimeout(check, left);
    };
    const touch = () => {
      if (Date.now() >= deadline) return check();
      deadline = Date.now() + inactivity;
    };
    const failedSave = () => setFailed(true);
    check();
    const events = ["pointerdown", "keydown", "wheel", "input"] as const;
    for (const event of events) window.addEventListener(event, touch, true);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    window.addEventListener(vaultSaveError, failedSave);
    return () => {
      window.clearTimeout(timer);
      for (const event of events)
        window.removeEventListener(event, touch, true);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
      window.removeEventListener(vaultSaveError, failedSave);
    };
  }, [open]);

  if (state === "locked")
    return (
      <Locked
        draft={draft}
        onOpen={() => {
          setDraft(undefined);
          setState("open");
          if (draft) void flushVault().catch(() => setFailed(true));
        }}
      />
    );
  return (
    <Vault.Provider
      value={{
        enabled: open,
        activated: () => setState("open"),
        lock,
        encryptBackup,
      }}
    >
      {children}
      {failed && (
        <div
          role="alert"
          className="fixed inset-x-3 top-4 z-[150] mx-auto flex max-w-lg items-center gap-3 rounded-xl border bg-popover p-3 text-sm text-popover-foreground shadow-lg"
        >
          <p>
            Vault changes couldn’t be saved. Keep Daykeel open and free up
            storage or export an encrypted backup.
          </p>
          <Button
            variant="outline"
            onClick={() =>
              void flushVault().then(
                () => setFailed(false),
                () => setFailed(true),
              )
            }
          >
            Retry save
          </Button>
        </div>
      )}
    </Vault.Provider>
  );
}

export function VaultControls({ disabled }: { disabled: boolean }) {
  const vault = useVault();
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [changed, setChanged] = useState(false);
  const action = vault.enabled ? "Change password" : "Set up vault";
  function close() {
    setShow(false);
    setError("");
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const data = new FormData(form);
    const password = String(data.get("password") ?? "");
    if (password.trim().length < 12)
      return setError("Use at least 12 characters.");
    if (password !== data.get("confirm"))
      return setError("Passwords don’t match.");
    setBusy(true);
    setError("");
    try {
      if (vault.enabled) {
        await changeVaultPassword(String(data.get("current") ?? ""), password);
        setChanged(true);
      } else {
        await enableVault(password, parseStore);
        vault.activated();
      }
      form.reset();
      close();
    } catch {
      if (hasVault() && !vault.enabled) {
        vault.activated();
        setError(
          "Vault saved. Reload to finish removing the older local copies.",
        );
      } else
        setError(
          vault.enabled
            ? "Couldn’t change the password. Check your current password and available storage."
            : "Couldn’t create the vault. Check device storage and try again. Your original data is unchanged.",
        );
    } finally {
      setBusy(false);
    }
  }

  if (!vaultAvailable())
    return (
      <span className="text-xs text-muted-foreground">
        Web Crypto unavailable
      </span>
    );
  return (
    <div className="flex flex-wrap items-center gap-2">
      {changed && (
        <span role="status" className="text-xs text-muted-foreground">
          Password changed
        </span>
      )}
      <Button
        size="sm-touch"
        variant="outline"
        disabled={disabled}
        onClick={() => {
          setChanged(false);
          setShow(true);
        }}
      >
        {action}
      </Button>
      {vault.enabled && (
        <Button size="sm-touch" onClick={vault.lock}>
          <LockKeyhole />
          Lock now
        </Button>
      )}
      {show && (
        <Dialog
          open
          onOpenChange={(next) => {
            if (!next && !busy) close();
          }}
        >
          <DialogPopup
            className="max-w-md overflow-hidden max-sm:pb-safe"
            showCloseButton={!busy}
            closeButtonSize="icon-xl"
          >
            <DialogHeader>
              <DialogTitle>
                {vault.enabled
                  ? "Change vault password"
                  : "Set up encrypted vault"}
              </DialogTitle>
              <DialogDescription>
                {vault.enabled
                  ? "Existing backups still need their original password."
                  : "Encrypt all workspaces, decisions, chats and recurring reviews on this device. Daykeel locks after 15 minutes of inactivity."}
              </DialogDescription>
            </DialogHeader>
            <form
              onSubmit={submit}
              className="flex min-h-0 flex-col"
              onChange={() => setError("")}
            >
              <div className="min-h-0 space-y-4 overflow-y-auto px-5 pb-4 max-sm:[&_input]:min-h-11">
                {vault.enabled && (
                  <div className="grid gap-2">
                    <Label htmlFor="vault-current">Current password</Label>
                    <Input
                      id="vault-current"
                      name="current"
                      type="password"
                      autoComplete="current-password"
                      required
                    />
                  </div>
                )}
                <div className="grid gap-2">
                  <Label htmlFor="vault-new">New vault password</Label>
                  <Input
                    id="vault-new"
                    type="password"
                    autoComplete="new-password"
                    name="password"
                    placeholder="At least 12 characters"
                    required
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="vault-confirm">Confirm password</Label>
                  <Input
                    id="vault-confirm"
                    type="password"
                    autoComplete="new-password"
                    name="confirm"
                    required
                  />
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Keep this password somewhere safe. Daykeel cannot reset it.
                  New workspace backups use this password. Earlier exports and
                  provider credentials stay separate.
                </p>
                {error && (
                  <p
                    role="alert"
                    className="text-sm text-destructive-foreground"
                  >
                    {error}
                  </p>
                )}
              </div>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={close}
                  disabled={busy}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={busy}>
                  <ShieldCheck />
                  {busy
                    ? "Encrypting…"
                    : vault.enabled
                      ? "Change password"
                      : "Enable encryption"}
                </Button>
              </DialogFooter>
            </form>
          </DialogPopup>
        </Dialog>
      )}
    </div>
  );
}
