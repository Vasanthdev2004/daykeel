"use client";

/* Adapted from apps/web/src/components/chat/{TimelinePendingApprovalRow,
 * TimelineSystemDivider}.tsx and usage/UsageShareBar.tsx @ 0cf50e1 and Thesys dashboard trends/StatusTimeline
 * @ ddaec48. MIT, see LICENSE.shell and LICENSE.visuals. */
import { useState } from "react";
import {
  History,
  ShieldCheck,
  ShieldAlert,
  BookmarkPlus,
  Trash2,
  RotateCcw,
  MessageSquarePlus,
} from "lucide-react";
import { Badge } from "@/shell/components/ui/badge";
import { Button } from "@/shell/components/ui/button";
import { ActionButton } from "@/shell/components/ui/action-button";
import { Input } from "@/shell/components/ui/input";
import { Card } from "@/shell/components/ui/card";
import {
  Dialog,
  DialogHeader,
  DialogPopup,
  DialogTitle,
  DialogDescription,
} from "@/shell/components/ui/dialog";
import { SettingsGroup } from "@/shell/components/settings/SettingsGroup";
import { useWork } from "./context";
import {
  adopt,
  adoptionBlock,
  sameAssumptions,
  checkpoint,
  describe,
  restorePoint,
  reviewPoint,
  historyLimit,
  type Version,
} from "../lib/history";
import type { Decision, Workspace } from "../lib/tools";

function when(at: number) {
  return new Date(at).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

// The status strip links each period to a keyboard-accessible preview.
const tones = {
  good: "bg-(--mint)",
  bad: "bg-(--red)",
  warning: "bg-warning",
};
function VersionStrip({
  points,
  select,
}: {
  points: Version[];
  select: (v: Version) => void;
}) {
  const [hover, setHover] = useState<Version | null>(null);
  if (!points.length) return null;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
      <div
        role="group"
        aria-label="Saved plans, oldest first"
        className="-mx-1 flex max-w-full gap-0.5 overflow-x-auto p-1"
        onMouseLeave={() => setHover(null)}
      >
        {points
          .slice()
          .reverse()
          .map((v, i) => (
            <Button
              key={v.id}
              variant="ghost"
              size="sm"
              className="h-7 w-6 shrink-0 rounded-sm px-0 pointer-coarse:h-10 pointer-coarse:w-10 pointer-coarse:after:min-w-0 pointer-coarse:after:min-h-0"
              data-period={i}
              aria-label={"Preview " + v.label + " · " + when(v.at)}
              onMouseEnter={() => setHover(v)}
              onFocus={() => setHover(v)}
              onBlur={() => setHover(null)}
              onClick={() => select(v)}
            >
              <span
                className={
                  "h-2 w-full rounded-xs " +
                  tones[v.state] +
                  (hover === v ? "" : hover ? " opacity-40" : " opacity-70")
                }
              />
            </Button>
          ))}
      </div>
      <div className="flex min-w-0 grow flex-wrap items-baseline gap-1.5 text-xs text-muted-foreground">
        <span className="truncate">
          {hover
            ? hover.label
            : points.length + " of " + historyLimit + " saved"}
        </span>
        <span className="ml-auto wrap-anywhere tabular-nums">
          {hover
            ? hover.summary
            : points.length > 1
              ? "Oldest to newest"
              : null}
        </span>
      </div>
    </div>
  );
}

export function ApprovalNotice() {
  const { t, l, openHistory } = useWork();
  if (!t.approved) return null;
  const v = t.approved;
  const saved = reviewPoint(l, v, t.plan);
  const stale = !saved || saved.stale;
  const changed =
    !stale &&
    (describe(l, t.plan).key !== v.key ||
      t.code !== v.code ||
      !sameAssumptions(t.plan, saved.plan));
  return (
    <div
      role="group"
      aria-label="Plan approval"
      data-v2-item-type="approval_request"
      className="my-1.5 flex min-w-0 flex-col gap-2.5 rounded-xl border border-border/60 bg-card p-3 text-xs"
    >
      <div className="flex min-w-0 flex-wrap items-start gap-x-2 gap-y-1">
        <div className="flex min-w-0 flex-1 basis-48 items-start gap-2 wrap-anywhere">
          {stale ? (
            <ShieldAlert
              aria-hidden
              className="mt-0.5 size-4 shrink-0 text-warning"
            />
          ) : (
            <ShieldCheck
              aria-hidden
              className="mt-0.5 size-4 shrink-0 text-muted-foreground"
            />
          )}
          <div className="min-w-0">
            <div className="font-medium">
              {stale
                ? "Approved plan needs review"
                : changed
                  ? "Changes since approval"
                  : "Approved on this device"}
            </div>
            <p className="mt-1 text-muted-foreground">
              {when(v.at)} · {v.summary}
            </p>
            {stale && saved && (
              <p className="mt-1">
                With current ledger · {saved.result.summary}
              </p>
            )}
          </div>
        </div>
        <Button size="sm-touch" variant="outline" onClick={() => openHistory()}>
          View history
        </Button>
      </div>
    </div>
  );
}
export function DecisionHistory() {
  const { t, openHistory } = useWork();
  return (
    <Card
      title="Decision history"
      className="tool"
      actions={
        <Button variant="outline" size="sm" onClick={() => openHistory()}>
          <History />
          Review plans
        </Button>
      }
    >
      {t.restores?.length ? (
        <VersionStrip points={t.restores} select={(v) => openHistory(v.id)} />
      ) : (
        <p className="text-sm text-muted-foreground">
          Save a version, add a note or approve the current plan on this device.
        </p>
      )}
    </Card>
  );
}

export function HistoryDialog({
  initial,
  onCommit,
  onClose,
}: {
  initial?: string;
  onCommit: (next: Workspace) => void;
  onClose: () => void;
}) {
  const { t, l, book, notify, draftPaused } = useWork();
  const w = book[book.current];
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [preview, setPreview] = useState<Version | "approve" | undefined>(() =>
    initial === "approve"
      ? "approve"
      : t.restores?.find((v) => v.id === initial),
  );
  const parent = w.tools.find((d) => t.origin === d.id);
  const block = draftPaused
    ? "Confirm payment terms before approving this plan."
    : adoptionBlock(w, t);
  const points = t.restores ?? [];
  const notes = t.notes ?? [];
  const result = describe(l, t.plan);
  const approved = t.approved && reviewPoint(l, t.approved, t.plan);
  const isApproved =
    t.approved &&
    approved &&
    !approved.stale &&
    result.key === t.approved.key &&
    t.code === t.approved.code &&
    sameAssumptions(t.plan, approved.plan);
  const review =
    preview && preview !== "approve" ? reviewPoint(l, preview, t.plan) : null;
  function save(d: Decision) {
    onCommit({ ...w, tools: w.tools.map((item) => (item === t ? d : item)) });
  }
  function restore(v: Version) {
    const d = restorePoint(w, t, v);
    if (!d) return;
    save(d);
    onClose();
    notify(
      review?.pruned
        ? "Restored with current payment limits. Incompatible changes were removed."
        : { success: "Plan restored against the current ledger." },
    );
  }
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogPopup className="max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {preview === "approve"
              ? "Review for approval"
              : preview
                ? "Restore a plan"
                : "Decision history"}
          </DialogTitle>
          <DialogDescription className="wrap-anywhere">
            {t.name} · Ledger revision {l.revision}
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 space-y-5 overflow-y-auto px-5 pb-5 text-sm wrap-anywhere max-sm:[&_button]:min-h-10 max-sm:[&_input]:h-10">
          {preview ? (
            <div className="space-y-4" key="confirmation">
              <SettingsGroup>
                <div className="p-3 font-medium tabular-nums">
                  <div className="text-xs text-muted-foreground">
                    Current scenario
                  </div>
                  {result.summary}
                </div>
                {preview === "approve" ? (
                  <div className="space-y-1 p-3">
                    {parent && (
                      <p className="text-xs text-muted-foreground">
                        Replacing the plan in {parent.name} ·{" "}
                        {describe(l, parent.plan).summary}
                      </p>
                    )}
                    <p>
                      {parent
                        ? "Adopt this copy into " +
                          parent.name +
                          " and keep both decisions."
                        : "Save this plan as the approved version on this device."}{" "}
                      Approval leaves your transactions and statements
                      unchanged.
                    </p>
                    {result.state === "bad" && (
                      <p className="font-medium text-destructive">
                        This scenario falls below your reserve.
                      </p>
                    )}
                    {block && <p role="alert">{block}</p>}
                  </div>
                ) : (
                  <>
                    <div className="p-3">
                      <div className="break-words text-xs text-muted-foreground">
                        {preview.label} · {when(preview.at)} · Revision{" "}
                        {preview.revision}
                      </div>
                      {preview.summary}
                    </div>
                    <div className="p-3 font-medium tabular-nums">
                      <div className="text-xs font-normal text-muted-foreground">
                        Restored with today’s ledger
                      </div>
                      {review?.result.summary ??
                        "This version is incompatible with the current account."}
                      {review?.pruned && (
                        <p className="mt-2">
                          A payment, limit or renewal changed. Incompatible
                          edits will be removed.
                        </p>
                      )}
                      {review && (
                        <p className="mt-2 text-xs text-muted-foreground">
                          Your current scenario will be saved first.
                          Transactions and approvals stay in place.
                        </p>
                      )}
                    </div>
                  </>
                )}
              </SettingsGroup>
              <div className="flex flex-wrap justify-end gap-2 border-t border-border/60 pt-4 max-sm:*:grow">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPreview(undefined)}
                >
                  Back to history
                </Button>
                {preview === "approve" ? (
                  <Button
                    size="sm"
                    disabled={!!block}
                    onClick={() => {
                      const next = adopt(w, t);
                      if (next) {
                        onCommit(next);
                        onClose();
                        notify({
                          success: parent
                            ? "Scenario adopted into " + parent.name + "."
                            : "Plan approved on this device.",
                        });
                      }
                    }}
                  >
                    <ShieldCheck />
                    Approve plan
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    disabled={!review}
                    onClick={() => restore(preview)}
                  >
                    <RotateCcw />
                    Restore plan
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <>
              <SettingsGroup>
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                  <div>
                    <div className="text-xs text-muted-foreground">
                      Current scenario
                    </div>
                    <div className="font-medium tabular-nums">
                      {result.summary}
                    </div>
                  </div>
                  {isApproved && !parent ? (
                    <Badge variant="success">
                      <ShieldCheck />
                      Approved
                    </Badge>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!!block}
                      onClick={() => setPreview("approve")}
                    >
                      <ShieldCheck />
                      {parent ? "Adopt scenario" : "Approve plan"}
                    </Button>
                  )}
                  {block && (
                    <p className="basis-full text-xs text-muted-foreground">
                      {block}
                    </p>
                  )}
                </div>
                {t.approved && (
                  <Button
                    size="multiline"
                    variant="ghost"
                    className="w-full justify-start rounded-none px-3 py-2.5 text-left text-xs font-normal"
                    onClick={() => setPreview(t.approved)}
                  >
                    <ShieldCheck className="text-icon-muted" />
                    <span>Approved on this device</span>
                    <span className="ml-auto text-muted-foreground">
                      {when(t.approved.at)}
                    </span>
                  </Button>
                )}
              </SettingsGroup>
              <div className="space-y-2">
                <h3 className="font-medium">Saved versions</h3>
                <form
                  className="flex items-center gap-2 max-[355px]:flex-col max-[355px]:items-stretch"
                  onSubmit={(e) => {
                    e.preventDefault();
                    save(
                      checkpoint(w, t, "saved", name.trim() || "Saved plan"),
                    );
                    setName("");
                  }}
                >
                  <Input
                    size="sm"
                    aria-label="Version name"
                    maxLength={90}
                    placeholder="Name this version"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                  <Button type="submit" size="sm">
                    <BookmarkPlus />
                    Save version
                  </Button>
                </form>
                <VersionStrip points={points} select={setPreview} />
                {!!points.length && (
                  <SettingsGroup className="max-h-56 overflow-y-auto">
                    {points.map((v) => (
                      <Button
                        key={v.id}
                        variant="ghost"
                        size="multiline"
                        className="flex w-full items-center justify-between gap-2 rounded-none px-3 py-2.5 text-left after:inset-x-0 max-sm:flex-col max-sm:items-stretch max-sm:gap-1"
                        onClick={() => setPreview(v)}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm wrap-anywhere">
                            {v.label}
                          </span>
                          <span className="block text-xs font-normal tabular-nums text-muted-foreground">
                            {v.summary}
                          </span>
                        </span>
                        <span className="shrink-0 text-right text-xs font-normal tabular-nums text-muted-foreground max-sm:text-left">
                          {when(v.at)}
                        </span>
                      </Button>
                    ))}
                  </SettingsGroup>
                )}
              </div>
              <div className="space-y-2 border-t border-border/60 pt-4">
                <div className="flex flex-wrap items-baseline gap-1.5">
                  <h3 className="font-medium">Notes</h3>
                  <span className="text-xs text-muted-foreground">
                    Saved on this device
                  </span>
                </div>
                <form
                  className="flex items-center gap-2 max-[355px]:flex-col max-[355px]:items-stretch"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!note.trim() || notes.length >= 100) return;
                    save({
                      ...t,
                      notes: [
                        {
                          id: crypto.randomUUID(),
                          at: Date.now(),
                          text: note.trim(),
                          revision: l.revision,
                        },
                        ...notes,
                      ],
                    });
                    setNote("");
                  }}
                >
                  <Input
                    value={note}
                    size="sm"
                    aria-label="Decision note"
                    placeholder="Why this decision?"
                    maxLength={600}
                    onChange={(e) => setNote(e.target.value)}
                  />
                  <Button
                    size="sm"
                    type="submit"
                    variant="outline"
                    disabled={!note.trim() || notes.length >= 100}
                  >
                    <MessageSquarePlus />
                    Add note
                  </Button>
                </form>
                {notes.map((n) => (
                  <div className="flex items-start gap-2" key={n.id}>
                    <div className="min-w-0 flex-1 break-words">
                      <div className="text-xs text-muted-foreground">
                        {when(n.at)} · Revision {n.revision}
                      </div>
                      {n.text}
                    </div>
                    <ActionButton
                      aria-label="Delete note"
                      className="max-sm:size-10"
                      onClick={() =>
                        save({
                          ...t,
                          notes: notes.filter((other) => n.id !== other.id),
                        })
                      }
                    >
                      <Trash2 />
                    </ActionButton>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </DialogPopup>
    </Dialog>
  );
}
