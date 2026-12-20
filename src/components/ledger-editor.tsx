"use client";

import { PanelsTopLeft } from "lucide-react";
import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import type { ProviderState } from "@/lib/providers";
import { Button } from "@/shell/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shell/components/ui/empty";
import WorkspaceApp from "./workspace";
import { VaultGate } from "./vault";
import { flushVault, forgetVault } from "@/lib/vault-storage";

// The online app and the offline launcher replace the same localStorage record.
// Mount the workspace only after acquiring the lock, before even its first load.
export default function LedgerEditor({
  initialProviders,
}: {
  initialProviders: ProviderState;
}) {
  // Native mobile has one WebView. Paired edits use the desktop's revision check.
  const mobile = initialProviders.platform === "mobile";
  const [status, setStatus] = useState<
    "opening" | "editing" | "busy" | "unavailable"
  >("opening");

  useEffect(() => {
    if (mobile) return;
    let active = true;
    let release: (() => void) | undefined;
    function stop() {
      active = false;
      release?.();
    }
    function hide() {
      // A cached page must never resume a mounted editor after giving up its lock.
      flushSync(() => setStatus("opening"));
      active = false;
      void flushVault()
        .catch(() => {})
        .finally(() => {
          forgetVault();
          stop();
        });
    }
    function restore(event: PageTransitionEvent) {
      if (event.persisted) window.location.reload();
    }
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", restore);

    // Ignore a setup immediately discarded by React Strict Mode.
    queueMicrotask(async () => {
      if (!active) return;
      try {
        await navigator.locks.request(
          "daykeel.ledger",
          { ifAvailable: true },
          (lock) => {
            if (!active) return;
            if (!lock) {
              setStatus("busy");
              return;
            }
            setStatus("editing");
            return new Promise<void>((resolve) => {
              release = resolve;
            });
          },
        );
      } catch {
        if (active) setStatus("unavailable");
      }
    });
    return () => {
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", restore);
      stop();
    };
  }, [mobile]);

  if (mobile || status === "editing")
    return (
      <VaultGate>
        <WorkspaceApp initialProviders={initialProviders} />
      </VaultGate>
    );
  if (status === "opening") return null;
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background">
      <Empty size="compact">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <PanelsTopLeft aria-hidden />
          </EmptyMedia>
          <EmptyTitle role="heading" aria-level={1}>
            {status === "busy"
              ? "Daykeel is open in another tab"
              : "Editing is unavailable"}
          </EmptyTitle>
          <EmptyDescription>
            {status === "busy"
              ? "Only one tab can edit this ledger at a time. Close the other tab or app window, then try again to load your latest changes."
              : "Daykeel needs Web Locks to protect your saved ledger. Open it on localhost or HTTPS in a browser that allows Web Locks."}
          </EmptyDescription>
        </EmptyHeader>
        <Button onClick={() => window.location.reload()}>Try again</Button>
      </Empty>
    </main>
  );
}
