/* Adapted from apps/web/src/components/settings/ProviderAuthenticationSection.tsx
   ProviderInstanceCard.tsx and ProviderAuthTerminal.tsx @ 0cf50e1. MIT, see LICENSE.shell. */
"use client";
import { useEffect, useRef, useState } from "react";
import { post } from "@/lib/transport";
import {
  Copy,
  Eye,
  EyeOff,
  ExternalLink,
  RefreshCw,
  Terminal,
} from "lucide-react";
import { loginCommands, type CliId, type CliStatus } from "@/lib/providers";
import { Button } from "../ui/button";
import { ActionButton } from "../ui/action-button";
import { Spinner } from "../ui/spinner";
import { Input } from "../ui/input";
import { SettingsRow } from "./settingsLayout";

export async function providerRequest(data: object, signal?: AbortSignal) {
  const res = await post("/api/providers", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-What-If": "1" },
    body: JSON.stringify(data),
    signal,
    cache: "no-store",
    redirect: "error",
  });
  if (!res.ok) {
    const error = await res.json().catch(() => null);
    throw Error(error?.error || "Provider unavailable. Please try again.");
  }
  return res;
}

function ConnectionStatus({
  text,
  ready = false,
}: {
  text: string;
  ready?: boolean;
}) {
  return (
    <span
      role="status"
      className="inline-flex items-center gap-1.5 text-xs font-normal text-muted-foreground"
    >
      <span
        aria-hidden
        className={
          "size-1.5 shrink-0 rounded-full " +
          (ready ? "bg-success-foreground" : "bg-muted-foreground")
        }
      />
      {text}
    </span>
  );
}

export function ApiCredentials({
  mobile,
  value,
  setValue,
  source,
  disabled,
  remove,
}: {
  value: string;
  setValue: (s: string) => void;
  source?: "saved" | "environment";
  mobile?: boolean;
  disabled: boolean;
  remove: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  // Adapted from apps/mobile/src/components/ui/SecretTextInput and
  // SecretRevealButton @ 0cf50e1. MIT, see LICENSE.shell.
  const [revealed, showKey] = useState(false);
  return (
    <SettingsRow
      title={
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          API key
          <ConnectionStatus
            ready={!!source && !value.trim()}
            text={
              value.trim()
                ? "Key entered"
                : source === "saved"
                  ? "Saved"
                  : source === "environment"
                    ? "From environment"
                    : "Required"
            }
          />
        </span>
      }
      description={
        mobile
          ? source === "saved"
            ? "A key is saved on this device. Leave blank to keep it."
            : "Saved securely on this device and excluded from workspace backups."
          : source === "saved"
            ? "A key is saved for this browser. Leave blank to keep it."
            : source === "environment"
              ? "Using a server environment key. Enter a key to override it for this browser."
              : "Saved encrypted on this computer and linked to this browser. Clearing its cookies removes access."
      }
      control={
        source === "saved" ? (
          <div className="flex flex-wrap gap-1.5">
            {confirm && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setConfirm(false)}
              >
                Cancel
              </Button>
            )}
            <Button
              size="sm"
              disabled={disabled}
              variant="destructive-outline"
              onClick={() => (confirm ? remove() : setConfirm(true))}
            >
              {confirm ? "Confirm removal" : "Remove key"}
            </Button>
          </div>
        ) : undefined
      }
    >
      <div className="flex min-w-0 items-center gap-1.5 py-2 text-sm leading-normal">
        <Input
          size="sm"
          aria-label="API key"
          type={mobile && revealed ? "text" : "password"}
          autoCapitalize="none"
          autoCorrect="off"
          enterKeyHint="done"
          autoComplete="off"
          spellCheck={false}
          value={value}
          disabled={disabled}
          maxLength={4096}
          placeholder={source ? "••••••••••••" : "Paste your API key"}
          onChange={(event) => {
            setValue(event.target.value);
            if (!event.target.value) showKey(false);
          }}
        />
        {mobile && (
          <Button
            size="icon-sm"
            type="button"
            variant="ghost-muted"
            aria-label={revealed ? "Hide API key" : "Show API key"}
            disabled={!value || disabled}
            onClick={() => showKey(!revealed)}
          >
            {revealed ? <EyeOff /> : <Eye />}
          </Button>
        )}
      </div>
    </SettingsRow>
  );
}

const details = {
  codex:
    "Sign in with ChatGPT in your browser. Codex manages the local OAuth session.",
  claude: "Complete Claude Code sign-in in the terminal, then return here.",
  opencode:
    "Pick a provider in the OpenCode terminal and follow its login steps. Connected providers share this model list.",
};
const docs = {
  codex: "https://developers.openai.com/codex/cli/",
  claude: "https://code.claude.com/docs/en/setup",
  opencode: "https://opencode.ai/docs/",
};

export function ProviderAuthenticationSection({
  id,
  terminal,
  update,
  disabled,
}: {
  id: CliId;
  terminal: boolean;
  update: (info: CliStatus) => void;
  disabled: boolean;
}) {
  const [info, setInfo] = useState<CliStatus>();
  const [busy, setBusy] = useState<"check" | "login" | null>("check");
  const [url, setUrl] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  const command = loginCommands[id];

  async function run(action: "status" | "login") {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    const signal = controller.signal;
    setError("");
    setMessage("");
    setUrl("");
    setBusy(action === "status" ? "check" : "login");
    try {
      if (action === "login") {
        const response = await providerRequest(
          { action, provider: id },
          signal,
        );
        if (id !== "codex") {
          setMessage("Finish in the terminal, then choose Check status.");
          return;
        }
        const reader = response
          .body!.pipeThrough(new TextDecoderStream())
          .getReader();
        let buffer = "",
          complete = false;
        while (!complete) {
          const chunk = await reader.read();
          if (chunk.done) throw Error("Sign-in ended before it completed.");
          const lines = (buffer + chunk.value).split("\n");
          buffer = lines.pop()!;
          for (const line of lines) {
            if (!line) continue;
            const step = JSON.parse(line);
            if (step.url) setUrl(step.url);
            else if (step.success) complete = true;
            else
              throw Error(
                "Sign-in expired or was cancelled. Try again or run codex login.",
              );
          }
        }
        setUrl("");
      }
      const result: CliStatus = await (
        await providerRequest({ action: "status", provider: id }, signal)
      ).json();
      if (!signal.aborted) {
        setInfo(result);
        update(result);
      }
    } catch (err) {
      if (!signal.aborted)
        setError(
          err instanceof Error
            ? err.message
            : "Couldn’t check your connection.",
        );
    } finally {
      if (!signal.aborted) {
        setBusy(null);
        setUrl("");
      }
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => void run("status"), 0);
    return () => {
      clearTimeout(timer);
      active.current?.abort();
    };
    // A provider change remounts this section. An edit to the form must not restart OAuth.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  function cancel() {
    active.current?.abort();
    setBusy(null);
    setUrl("");
    setMessage("Sign-in cancelled.");
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(url || command);
      setMessage(url ? "Link copied." : "Command copied.");
    } catch {
      setError("Select the command and copy it manually.");
    }
  }
  const statusLabel =
    busy === "check"
      ? "Checking local session…"
      : busy === "login"
        ? "Signing in…"
        : info?.connected
          ? "Signed in"
          : info?.installed === false
            ? "CLI not found"
            : info
              ? "Not signed in"
              : "Status unavailable";
  return (
    <SettingsRow
      title={
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          Account
          <ConnectionStatus
            text={statusLabel}
            ready={!busy && info?.connected}
          />
        </span>
      }
      description={
        info?.connected && id !== "opencode" && !busy
          ? "Signing in again changes the shared account in your terminal."
          : details[id]
      }
      control={
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {busy === "login" ? (
            <>
              {url ? (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    render={<a href={url} target="_blank" rel="noreferrer" />}
                  >
                    Open browser <ExternalLink />
                  </Button>
                  <ActionButton aria-label="Copy sign-in link" onClick={copy}>
                    <Copy />
                  </ActionButton>
                </>
              ) : (
                <Spinner size="sm" />
              )}
              <Button size="sm" variant="ghost-muted" onClick={cancel}>
                Cancel
              </Button>
            </>
          ) : (
            <>
              {info?.installed === false ? (
                <Button
                  variant="outline"
                  size="sm"
                  render={
                    <a href={docs[id]} target="_blank" rel="noreferrer" />
                  }
                >
                  Install CLI <ExternalLink />
                </Button>
              ) : (
                (id === "codex" || terminal) && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={disabled || !!busy}
                    onClick={() => void run("login")}
                  >
                    {id === "codex" ? (
                      "Sign in with ChatGPT"
                    ) : (
                      <>
                        <Terminal />
                        Sign in via terminal
                      </>
                    )}
                  </Button>
                )
              )}
              <ActionButton
                aria-label="Check status"
                disabled={disabled || !!busy}
                onClick={() => void run("status")}
              >
                {busy === "check" ? <Spinner /> : <RefreshCw />}
              </ActionButton>
            </>
          )}
        </div>
      }
    >
      <div className="py-2 text-xs text-muted-foreground">
        {url ? (
          <p>
            Open the browser link to finish signing in. This updates your shared
            Codex session.
          </p>
        ) : (
          <div className="flex min-w-0 items-center gap-1 rounded-md border border-border/70 bg-muted/40 py-0.5 pr-0.5 pl-2">
            <code className="min-w-0 flex-1 select-all break-all font-mono text-xs text-foreground">
              {command}
            </code>
            <ActionButton
              size="icon-xs"
              aria-label="Copy login command"
              onClick={copy}
            >
              <Copy />
            </ActionButton>
          </div>
        )}
        {message && (
          <p className="mt-1" role="status">
            {message}
          </p>
        )}
        {error && (
          <p className="py-1 text-destructive-foreground" role="alert">
            {error}
          </p>
        )}
      </div>
    </SettingsRow>
  );
}
