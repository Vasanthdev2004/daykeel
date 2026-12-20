"use client";
/* Adapted from T3 Tools Inc. components/SavedViewsMenu.tsx, ui/dialog and
 * ui/textarea @ 0cf50e1. MIT, see LICENSE.shell. */
import { useState } from "react";
import {
  ChartPie,
  ChartSpline,
  LayoutDashboard,
  SlidersHorizontal,
  Wallet,
  ArrowUp,
} from "lucide-react";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@/shell/components/ui/dialog";
import { Button } from "@/shell/components/ui/button";
import { Textarea } from "@/shell/components/ui/textarea";
import { Label } from "@/shell/components/ui/label";
import { useWork } from "./context";

export function ComposeDashboard({
  close,
  submit,
  initial,
}: {
  close: () => void;
  submit: (question: string) => void;
  initial: string;
}) {
  const { l } = useWork();
  const personal = l.space === "Personal";
  const examples = [
    {
      label: "Overview",
      icon: LayoutDashboard,
      text: "Build a dashboard with income, expenses and closing balance in a row. Put a balance area chart beside a spending donut, then a waterfall showing how the balance changed. Include period and status filters.",
    },
    {
      label: "Spending",
      icon: ChartPie,
      text: "Build a spending dashboard with a category treemap, merchant bars, a daily heatmap and a searchable transactions table. Include period and status filters.",
    },
    {
      label: "Cash flow",
      icon: ChartSpline,
      text: "Create a dashboard with a line chart of balances, bars for cash flow and a funnel showing cash remaining after commitments. Include the lowest balance and reserve shortfall.",
    },
    ...(personal
      ? [
          {
            label: "Accounts",
            icon: Wallet,
            text: "Build a dashboard comparing account balances. Show my spending by category and projected savings, then list transactions for the active account.",
          },
        ]
      : []),
    {
      label: "What if",
      icon: SlidersHorizontal,
      text:
        "Build a dashboard with a scenario form for " +
        (personal
          ? "price, purchase date, payment timing, advance and skipping renewals"
          : "purchase price, invoice date and advance") +
        ". Compare original and proposed balances, with the lowest balance and reserve gap in a row.",
    },
  ];
  const [value, setValue] = useState(initial || examples[0].text);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogPopup className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Compose dashboard</DialogTitle>
          <DialogDescription>
            Choose a starting point or describe the charts, filters and inputs
            you want.
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex min-h-0 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            if (value.trim()) {
              close();
              submit(value.trim());
            }
          }}
        >
          <div className="min-h-0 space-y-4 overflow-y-auto px-5 pb-5">
            <div
              role="group"
              aria-label="Dashboard examples"
              className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap"
            >
              {examples.map(({ label, icon: Icon, text }) => (
                <Button
                  type="button"
                  size="sm-touch"
                  className="text-sm last:odd:col-span-full"
                  key={label}
                  variant={text === value ? "default" : "outline"}
                  aria-pressed={text === value}
                  onClick={() => setValue(text)}
                >
                  <Icon />
                  {label}
                </Button>
              ))}
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-sm" htmlFor="dashboard-prompt">
                  Dashboard request
                </Label>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {value.length} / 500
                </span>
              </div>
              <Textarea
                id="dashboard-prompt"
                className="w-full"
                rows={4}
                value={value}
                maxLength={500}
                onChange={(event) => setValue(event.target.value)}
              />
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Your provider receives this request, layout IDs
              {personal ? "" : " and the sample dates and lock"}. Account names
              and amounts stay on this device unless you type them here.
            </p>
          </div>
          <DialogFooter className="max-sm:*:min-h-11">
            <Button size="sm" variant="outline" type="button" onClick={close}>
              Cancel
            </Button>
            <Button size="sm" type="submit" disabled={!value.trim()}>
              Generate dashboard
              <ArrowUp />
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}
