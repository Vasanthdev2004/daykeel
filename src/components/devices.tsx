/* Adapted from apps/web/src/components/settings/AuthorizedClientsSettings.tsx
   and ui/qr-code.tsx @ 0cf50e1. MIT, see LICENSE.shell. */
"use client";

import { useState, useEffect, useSyncExternalStore } from "react";
import { Copy, Monitor, Smartphone, Wifi } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import {
  SettingsRow,
  SettingsSection,
} from "@/shell/components/settings/settingsLayout";
import { Button } from "@/shell/components/ui/button";
import { Badge } from "@/shell/components/ui/badge";
import { Input } from "@/shell/components/ui/input";
import { ChoiceSelect } from "@/shell/components/ui/choices";
import {
  connectPhone,
  disconnectPhone,
  getPhone,
  noPhone,
  observePhone,
  parseInvitation,
  type Desktop,
  type HostStatus,
} from "@/lib/companion";
import { providers, type Selection } from "@/lib/providers";

const permission =
  "This phone can read and edit every desktop workspace and use the selected model’s allowance. Sign-in details stay on the desktop.";
function Code({ value }: { value: string }) {
  return (
    <div className="px-4 py-4 text-center" aria-live="polite">
      <p className="text-xs text-muted-foreground">
        Check that both devices show this code
      </p>
      <p className="mt-2 font-mono text-3xl tracking-widest tabular-nums">
        {value.slice(0, 3)} {value.slice(3)}
      </p>
    </div>
  );
}
function Model({ active }: { active: Selection }) {
  return (
    <SettingsRow
      title="Desktop model"
      description={providers[active.provider].name}
      control={
        <span className="break-all text-sm font-medium">{active.model}</span>
      }
    />
  );
}
function DesktopDevices({
  host,
  active,
}: {
  host: Desktop;
  active: Selection;
}) {
  const [interfaces, setInterfaces] = useState<string[]>([]);
  const [chosen, choose] = useState("");
  const [view, setView] = useState<HostStatus>({ state: "off" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const ip = interfaces.includes(chosen) ? chosen : interfaces[0];
  useEffect(() => {
    let live = true;
    const unsubscribe = host.onStatus((next) => {
      setView(next);
      setCopied(false);
      setError("");
    });
    void Promise.all([host.status(), host.interfaces()])
      .then(([status, ips]) => {
        if (live) {
          setView(status);
          setInterfaces(ips);
        }
      })
      .catch(() => setError("Couldn’t check the desktop connection."));
    return () => {
      live = false;
      unsubscribe();
    };
  }, [host]);
  async function start() {
    setBusy(true);
    setError("");
    try {
      setView(await host.start(ip));
    } catch {
      setError(
        "Couldn’t start pairing. Check the network and local storage, then reopen Devices.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <SettingsSection
      title="Phone access"
      icon={<Smartphone className="size-4" />}
      description="Use a trusted private Wi-Fi network. Keep this app open and the computer awake."
    >
      {view.state === "off" && (
        <>
          <SettingsRow
            title="Local network"
            description={
              ip
                ? "Choose the address on the same network as your phone."
                : "Join a private Wi-Fi network and reopen Devices."
            }
            control={
              ip ? (
                <ChoiceSelect
                  label="Network address"
                  value={ip}
                  items={interfaces.map((value) => ({ value, label: value }))}
                  onChange={choose}
                />
              ) : (
                <Wifi className="size-4" />
              )
            }
          />
          <Model active={active} />
          <SettingsRow
            title="Pair one phone"
            description={permission}
            control={
              <Button size="sm" disabled={!ip || busy} onClick={start}>
                {busy ? "Starting…" : "Connect phone"}
              </Button>
            }
          />
        </>
      )}
      {view.state === "inviting" && view.link && (
        <>
          <div className="flex flex-col items-center gap-3 px-4 py-4 text-center">
            <QRCodeSVG
              value={view.link}
              title="One-time phone pairing link"
              size={196}
              level="M"
              marginSize={4}
              className="max-w-full rounded-lg"
            />
            <div className="max-w-sm text-sm">
              Scan with your phone camera, or paste the link in Daykeel under
              Settings → Devices.
            </div>
            <span className="text-xs text-muted-foreground">
              One use · Expires at{" "}
              {new Date(view.expires!).toLocaleTimeString()}
            </span>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                void navigator.clipboard
                  .writeText(view.link!)
                  .then(() => setCopied(true))
                  .catch(() =>
                    setError(
                      "Clipboard unavailable. Scan the QR code instead.",
                    ),
                  )
              }
            >
              <Copy />
              {copied ? "Copied" : "Copy pairing link"}
            </Button>
          </div>
          <SettingsRow
            title="Waiting for phone"
            description="Only share this link with your own device."
            control={
              <Button
                size="sm"
                variant="outline"
                onClick={() => void host.stop()}
              >
                Cancel pairing
              </Button>
            }
          />
        </>
      )}
      {view.state === "pending" && (
        <>
          <Code value={view.code!} />
          <Model active={active} />
          <SettingsRow
            title="Allow this phone?"
            description={permission}
            control={
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void host.approve(false)}
                >
                  Deny
                </Button>
                <Button size="sm" onClick={() => void host.approve(true)}>
                  Allow
                </Button>
              </div>
            }
          />
        </>
      )}
      {view.state === "connected" && (
        <>
          <SettingsRow
            title="Phone connected"
            status={<Badge variant="secondary">Live</Badge>}
            description={permission}
            control={
              <Button
                size="sm"
                variant="outline"
                onClick={() => void host.stop()}
              >
                Stop sharing
              </Button>
            }
          />
          <Model active={active} />
        </>
      )}
      {error && (
        <p className="p-3 text-sm" role="alert">
          {error}
        </p>
      )}
    </SettingsSection>
  );
}

function PhoneDevices({ active }: { active: Selection }) {
  const phone = useSyncExternalStore(observePhone, getPhone, noPhone);
  const [link, setLink] = useState("");
  const ticket = phone.ticket ?? parseInvitation(link.trim());
  return (
    <SettingsSection
      title="Desktop connection"
      icon={<Monitor className="size-4" />}
    >
      {phone.session ? (
        <>
          <SettingsRow
            title="Connected to desktop"
            description="Edits save on the computer. Disconnect to return to your separate phone workspace."
            control={
              <Button
                size="sm-touch"
                variant="outline"
                disabled={phone.saving}
                onClick={() => disconnectPhone()}
              >
                {phone.saving ? "Saving…" : "Disconnect"}
              </Button>
            }
          />
          <Model active={active} />
        </>
      ) : phone.phase === "waiting" ? (
        <>
          <Code value={phone.code!} />
          <SettingsRow
            title="Waiting for desktop approval"
            description="Choose Allow on the computer only if both codes match."
            control={
              <Button
                size="sm"
                variant="outline"
                onClick={() => disconnectPhone()}
              >
                Cancel
              </Button>
            }
          />
        </>
      ) : (
        <>
          {!phone.ticket && (
            <div className="space-y-3 p-4">
              <p className="text-sm">
                On your desktop, open Settings → Devices → Connect phone. Scan
                the QR code with your camera or paste the link here.
              </p>
              <Input
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder="Paste pairing link"
                aria-label="Pairing link"
                maxLength={320}
                value={link}
                onChange={(e) => setLink(e.target.value)}
              />
              {link && !ticket && (
                <p role="alert" className="text-xs text-warning-foreground">
                  Enter a valid private network pairing link.
                </p>
              )}
            </div>
          )}
          <SettingsRow
            title={
              ticket
                ? "Connect to " + ticket.host + "?"
                : "Same Wi-Fi network required"
            }
            description="Open your desktop workspaces here and use its selected model. Your phone’s local data stays separate."
            control={
              <div className="flex w-full min-w-0 flex-wrap gap-2 max-sm:[&_button]:h-11 max-sm:[&_button]:grow max-sm:[&_button]:whitespace-normal max-sm:[&_button]:text-sm">
                {phone.ticket && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => disconnectPhone()}
                  >
                    Cancel
                  </Button>
                )}
                <Button
                  size="sm"
                  disabled={!ticket}
                  onClick={() => {
                    if (ticket) {
                      setLink("");
                      void connectPhone(ticket);
                    }
                  }}
                >
                  Connect to desktop
                </Button>
              </div>
            }
          />
          {phone.message && (
            <p role="alert" className="p-4 text-sm">
              {phone.message}
            </p>
          )}
        </>
      )}
    </SettingsSection>
  );
}
export function DevicePanel({ active }: { active: Selection }) {
  return window.whatIfDesktop ? (
    <DesktopDevices host={window.whatIfDesktop} active={active} />
  ) : (
    <PhoneDevices active={active} />
  );
}
