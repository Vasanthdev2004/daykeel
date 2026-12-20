"use client";

import { useId } from "react";
import {
  CalendarClock,
  ChartNoAxesCombined,
  ChartPie,
  ChevronRight,
  Gauge,
  Landmark,
  PanelsTopLeft,
  Repeat,
  ShoppingBag,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/shell/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@/shell/components/ui/dialog";
import { Input } from "@/shell/components/ui/input";
import { Label } from "@/shell/components/ui/label";
import { ScrollArea } from "@/shell/components/ui/scroll-area";
import { SettingsGroup } from "@/shell/components/settings/SettingsGroup";
import { workspace, type Decision, type Workspace } from "@/lib/tools";
import { useWork } from "./context";

const titles = {
  new: "New decision",
  bill: "Add sample bill",
  copy: "Duplicate scenario",
  rename: "Rename decision",
};
export type DecisionAction = keyof typeof titles;

const icons: Record<string, LucideIcon> = {
  timing: CalendarClock,
  limit: Gauge,
  accounts: Landmark,
  spending: ChartPie,
  planner: ChartNoAxesCombined,
  subscriptions: Repeat,
};

export function DecisionDialog({
  action,
  current,
  target,
  close,
  start,
  rename,
  addBill,
}: {
  action: DecisionAction;
  current: Workspace;
  target: Decision;
  close: () => void;
  start: (source: Decision, name?: string) => void;
  rename: (name: string) => void;
  addBill: () => void;
}) {
  const { openLibrary, book, accountName } = useWork();
  const { space, revision } = current.ledger;
  const personal = space === "Personal";
  const field = useId();
  const renaming = action === "rename";
  const copying = action === "copy";
  const label = renaming ? "Decision name" : "Scenario name";
  const templates = book.templates?.filter(
    (t) => t.personal === personal,
  ).length;
  const description = {
    new: personal
      ? "Use the balance and transactions in " + accountName + "."
      : "Start with the March sample in " + space + ".",
    bill: "All saved plans in " + space + " will recalculate.",
    copy:
      "Try different dates or amounts without changing “" + target.name + "”.",
    rename:
      "This changes the name everywhere in " +
      (personal ? accountName : space) +
      ".",
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogPopup
        className="max-w-md overflow-hidden max-sm:pb-safe"
        closeButtonSize="icon-xl"
      >
        <DialogHeader className="shrink-0 gap-1 px-5 pt-5 pb-4 max-sm:pt-4">
          <DialogTitle className="pe-10">{titles[action]}</DialogTitle>
          <DialogDescription className="wrap-anywhere [@media(max-height:360px)]:sr-only">
            {description[action]}
          </DialogDescription>
        </DialogHeader>
        {action === "new" ? (
          <>
            <ScrollArea
              className="h-auto max-h-[56dvh] min-h-0"
              radius="none"
              scrollFade
              focusRing={false}
            >
              <SettingsGroup variant="plain" className="mx-2 pb-2">
                {workspace(space).tools.map((decision) => {
                  const Icon =
                    icons[decision.id] ?? (personal ? Wallet : ShoppingBag);
                  return (
                    <Button
                      key={decision.id}
                      variant="ghost"
                      size="multiline"
                      className="w-full min-w-0 justify-start gap-3 px-3 py-2.5 text-left pointer-coarse:after:inset-x-0"
                      onClick={() => start({ ...decision, seen: revision })}
                    >
                      <Icon className="size-4.5 text-icon-muted" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] leading-5 font-medium sm:text-sm">
                          {decision.name}
                        </span>
                        <span className="mt-0.5 block text-sm leading-5 font-normal text-muted-foreground sm:text-[13px]">
                          {decision.question}
                        </span>
                      </span>
                      <ChevronRight className="size-4 text-icon-muted" />
                    </Button>
                  );
                })}
              </SettingsGroup>
            </ScrollArea>
            <DialogFooter className="shrink-0 px-2 py-1.5">
              <Button
                variant="ghost-muted"
                className="w-full justify-start gap-3 px-3 text-sm max-sm:h-11 pointer-coarse:after:inset-x-0"
                onClick={() => {
                  close();
                  openLibrary("templates");
                }}
              >
                <PanelsTopLeft />
                Decision templates
                <span className="ms-auto text-xs font-normal">
                  {templates ? templates + " saved" : "Save or import"}
                </span>
                <ChevronRight className="size-4" />
              </Button>
            </DialogFooter>
          </>
        ) : (
          <form
            className="flex min-h-0 flex-col"
            onSubmit={(event) => {
              event.preventDefault();
              if (action === "bill") return addBill();
              const name = String(
                new FormData(event.currentTarget).get("name"),
              ).trim();
              if (copying) start(target, name);
              else if (name) rename(name);
            }}
          >
            <div className="min-h-0 overflow-y-auto px-5 pt-1 pb-4">
              {action === "bill" ? (
                <SettingsGroup className="flex items-center justify-between gap-3 p-3 text-sm">
                  <span>
                    <span className="block font-medium">Software renewal</span>
                    <span className="text-muted-foreground">March 9</span>
                  </span>
                  <span className="font-semibold tabular-nums">−€200</span>
                </SettingsGroup>
              ) : (
                <>
                  <Label htmlFor={field} className="mb-2 text-sm">
                    {label}
                  </Label>
                  <Input
                    id={field}
                    name="name"
                    required={renaming}
                    pattern={renaming ? ".*\\S.*" : undefined}
                    onFocus={(event) => event.currentTarget.select()}
                    maxLength={42}
                    defaultValue={
                      renaming
                        ? target.name
                        : target.name + " · " + (current.counter + 1)
                    }
                    size="lg"
                  />
                </>
              )}
            </div>
            <DialogFooter className="shrink-0 flex-row justify-end px-5 py-3">
              <DialogClose
                render={
                  <Button
                    variant="outline"
                    className="max-sm:h-11 max-sm:flex-1"
                  />
                }
              >
                Cancel
              </DialogClose>
              <Button type="submit" className="max-sm:h-11 max-sm:grow">
                {renaming
                  ? "Rename"
                  : copying
                    ? "Create copy"
                    : "Confirm renewal"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogPopup>
    </Dialog>
  );
}
