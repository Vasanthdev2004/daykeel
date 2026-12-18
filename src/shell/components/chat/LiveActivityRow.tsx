/* Adapted from apps/web/src/components/chat/TimelineWorkGroupRows.tsx
   and TimelineWorkGroupRows.logic.ts @ 0cf50e1. MIT, see LICENSE.shell. */
"use client";

import { useEffect, useState } from "react";
import { ComposerBanner } from "./ComposerBanner";
import styles from "./LiveActivityRow.module.css";

export type StreamProgress = {
  received: boolean;
  blocks: number;
  chat?: boolean;
};

// Local elapsed time measures the pending request. Only provider output advances the status.
function WorkingTimer() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const startedAt = performance.now();
    const timer = window.setInterval(() => {
      setSeconds(Math.floor((performance.now() - startedAt) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <span
      aria-hidden
      className="ms-auto shrink-0 text-muted-foreground tabular-nums"
    >
      {seconds < 60
        ? seconds + "s"
        : Math.floor(seconds / 60) + "m " + (seconds % 60) + "s"}
    </span>
  );
}

export function LiveActivityRow({
  model,
  progress,
}: {
  model: string;
  progress?: StreamProgress;
}) {
  const received = progress?.received;
  const blocks = received ? progress.blocks : 0;
  const label = received
    ? progress?.chat
      ? "Writing reply…"
      : "Updating layout…"
    : "Generating with " + model + "…";

  return (
    <span
      data-stream-phase={received ? "receiving" : "waiting"}
      data-stream-blocks={blocks}
      className="flex min-w-0 flex-1 items-center gap-1.5 pe-2 text-secondary-label"
    >
      <span className={styles.shine} title={label}>
        {label}
      </span>
      {blocks > 0 && (
        <>
          <ComposerBanner.Separator />
          <span className="shrink-0 text-muted-foreground tabular-nums">
            {blocks} {blocks === 1 ? "section" : "sections"} ready
          </span>
        </>
      )}
      <WorkingTimer />
    </span>
  );
}
