"use client";

import {
  ArrowLeft,
  ChartNoAxesCombined,
  Clapperboard,
  ScanLine,
  ShoppingBasket,
} from "lucide-react";
import { Button } from "@/shell/components/ui/button";
import { Badge } from "@/shell/components/ui/badge";
import { useWork } from "./context";
import { StressTest } from "./stress-test";
import { FinancialReplay } from "./financial-replay";
import { ShoppingPlan } from "./shopping-plan";

export const todayTools = [
  { id: "stress", label: "Stress test", icon: ChartNoAxesCombined },
  { id: "snap", label: "Snap & Plan", icon: ScanLine },
  { id: "basket", label: "Can I buy both?", icon: ShoppingBasket },
  { id: "replay", label: "Financial replay", icon: Clapperboard },
] as const;
export type TodayTool = (typeof todayTools)[number]["id"];

export function ToolLinks({ open }: { open: (id: TodayTool) => void }) {
  const { p } = useWork();
  return (
    <nav
      aria-label="Planning tools"
      className="grid grid-cols-4 gap-1 border-y border-border py-2 @xl:gap-2"
    >
      {todayTools.map(({ id, label, icon: Icon }) => (
        <Button
          variant="ghost"
          size="multiline"
          key={id}
          aria-label={label}
          onClick={() => open(id)}
          className="min-h-14 min-w-0 flex-col gap-1.5 px-0.5 py-1.5 text-xs leading-4 sm:px-1 sm:text-xs @xl:text-[13px] @min-[44rem]:flex-row @min-[44rem]:gap-2.5 @min-[44rem]:text-sm"
        >
          <span className="relative">
            <Icon
              className="size-5 text-foreground"
              aria-hidden
              strokeWidth={1.85}
            />
            {id === "basket" && !!p.basket?.length && (
              <Badge
                size="sm"
                aria-hidden
                className="absolute -top-1.5 -right-3 h-4 min-w-4 rounded-full px-1"
              >
                {p.basket.length}
              </Badge>
            )}
          </span>
          <span className="block first-letter:uppercase">
            {id === "snap" ? (
              <>
                Snap<span className="@max-[20rem]:hidden"> &amp; Plan</span>
              </>
            ) : id === "basket" ? (
              <>
                <span className="@max-[30rem]:hidden">Can I </span>buy both?
              </>
            ) : id === "replay" ? (
              <>
                <span className="@max-[30rem]:hidden">Financial </span>replay
              </>
            ) : (
              label
            )}
          </span>
        </Button>
      ))}
    </nav>
  );
}

function ToolHeading({
  title,
  back,
  backLabel = "Back to Today",
}: {
  title: string;
  back: () => void;
  backLabel?: string;
}) {
  const { t, l, accountName } = useWork();
  return (
    <header className="max-md:-mt-2 max-md:flex max-md:items-center max-md:gap-2 md:space-y-2">
      <div className="flex items-center justify-between gap-3">
        <Button
          size="sm"
          variant="ghost-muted"
          className="-ms-2 text-sm max-md:size-11 max-md:rounded-full max-md:px-0"
          aria-label={backLabel}
          onClick={back}
        >
          <ArrowLeft className="max-md:size-5" />
          <span className="max-md:hidden">{backLabel}</span>
        </Button>
        <span className="truncate text-xs text-muted-foreground max-md:hidden">
          {l.space === "Personal" ? accountName : l.space} · {t.name}
        </span>
      </div>
      <h2 className="text-xl font-semibold tracking-tight md:text-3xl">
        {title}
      </h2>
    </header>
  );
}

export function TodayToolView({
  tool,
  back,
  top,
}: {
  tool: TodayTool;
  back: () => void;
  top: () => void;
}) {
  const { l, p } = useWork();
  const title = todayTools.find(({ id }) => id === tool)!.label;
  return (
    <div data-today-tool={tool} className="space-y-5">
      {tool === "snap" || tool === "basket" ? (
        <ShoppingPlan
          key={
            l.accountCurrency +
            ":" +
            l.revision +
            ":" +
            JSON.stringify(p.basket, (_, v) =>
              typeof v === "bigint" ? String(v) : v,
            )
          }
          startWithScan={tool === "snap"}
          back={back}
          top={top}
          heading={(scanning, cancelScan) => (
            <ToolHeading
              title={scanning ? "Snap & Plan" : "Can I buy both?"}
              back={cancelScan ?? back}
              backLabel={cancelScan ? "Back to basket" : undefined}
            />
          )}
        />
      ) : (
        <>
          <ToolHeading title={title} back={back} />
          {tool === "stress" ? <StressTest /> : <FinancialReplay />}
        </>
      )}
    </div>
  );
}
