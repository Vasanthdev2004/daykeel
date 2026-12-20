"use client";

/* Adapted from Thesys dashboard structure/{Dashboard,Section,Row,Card},
 * filters/FilterBar and metrics/Kpis @ ddaec48, and T3 Tools Inc.
 * components/chat/ProposedPlanCard.tsx and ui/menu.tsx @ 0cf50e1.
 * MIT, see LICENSE.visuals and LICENSE.shell. */
import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { z } from "zod/v4";
import {
  ArrowDownRight,
  ArrowUpRight,
  Braces,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronDown,
  Filter,
  LayoutDashboard,
  PanelsTopLeft,
  RotateCcw,
  TableProperties,
} from "lucide-react";
import { defineComponent } from "@/lib/openui";
import {
  headings,
  seriesLabels,
  metricLabels,
  filterIds,
  allFields,
  keys,
  chartOptions,
  chartLabels,
  type ChartStyle,
} from "@/lib/dashboard-catalog";
import {
  dashboardData,
  dashboardMetric,
  type Dataset,
  type Metric,
  type DashboardFilter,
} from "@/lib/dashboard-data";
import { formatAmount } from "@/lib/currencies";
import { validate } from "@/lib/layout-language";
import { layoutSummary } from "@/lib/layout-summary";
import { Card } from "@/shell/components/ui/card";
import { Button } from "@/shell/components/ui/button";
import { Spinner } from "@/shell/components/ui/spinner";
import { ChoiceMenu } from "@/shell/components/ui/choices";
import {
  Dialog,
  DialogPopup,
  DialogTitle,
  DialogDescription,
  DialogHeader,
} from "@/shell/components/ui/dialog";
import { Chart } from "@/visuals/dashboard/Chart";
import { cn } from "@/shell/lib/utils";
import { AnimatedAmount } from "./animated-amount";
import { LayoutTransition } from "./layout-transition";
import { DashboardForm } from "./dashboard-form";
import { useWork } from "./context";

const all: DashboardFilter = { period: "all", status: "all" };
const Filters = createContext<{
  filter: DashboardFilter;
  change: (next: DashboardFilter) => void;
}>({ filter: all, change: () => {} });
const Grouped = createContext(false);

// Today renders a locally generated board alongside the current decision.
// Chart choices in that board must never rewrite the decision program.
export const TodayBoard = createContext<{
  program: string;
  choose: (dataset: Dataset, kind: ChartStyle) => void;
} | null>(null);
const periods = {
  all: "Full period",
  first: "First half",
  last: "Second half",
} as const;
const statuses = {
  all: "All entries",
  settled: "Settled",
  planned: "Planned",
} as const;
function FilterBar({ fields }: { fields: readonly string[] }) {
  const { filter, change } = useContext(Filters);
  const ctx = useWork();
  const { note } = dashboardMetric(ctx, "closing", filter);
  return (
    <div className="space-y-1.5">
      <div
        role="group"
        aria-label="Dashboard filters"
        className="flex flex-wrap items-center gap-2"
      >
        {fields.map((field) =>
          field === "period" ? (
            <ChoiceMenu
              key={field}
              value={filter.period}
              items={keys(periods).map((value) => ({
                value,
                label: periods[value],
              }))}
              onChange={(period) => change({ ...filter, period })}
              trigger={
                <Button
                  size="compact"
                  variant="outline"
                  aria-label={"Period · " + periods[filter.period]}
                >
                  <CalendarDays />
                  {periods[filter.period]}
                  <ChevronDown />
                </Button>
              }
            />
          ) : (
            <ChoiceMenu
              key={field}
              value={filter.status}
              items={keys(statuses).map((value) => ({
                value,
                label: statuses[value],
              }))}
              onChange={(status) => change({ ...filter, status })}
              trigger={
                <Button
                  size="compact"
                  variant="outline"
                  aria-label={"Status · " + statuses[filter.status]}
                >
                  <Filter />
                  {statuses[filter.status]}
                  <ChevronDown />
                </Button>
              }
            />
          ),
        )}
        {(filter.period !== "all" || filter.status !== "all") && (
          <Button
            size="xs"
            variant="ghost-muted"
            onClick={() => change(all)}
            aria-label="Reset dashboard filters"
          >
            <RotateCcw />
            Reset
          </Button>
        )}
      </div>
      {note && (
        <div className="text-xs text-muted-foreground" role="status">
          {note} Filters affect the dashboard only.
        </div>
      )}
    </div>
  );
}

function MetricValue({ id }: { id: Metric }) {
  const ctx = useWork();
  const { filter } = useContext(Filters);
  const grouped = useContext(Grouped);
  const result = dashboardMetric(ctx, id, filter);
  const [row] = result.rows;
  const delta = row?.previous == null ? 0n : row.value - row.previous;
  const favorable = id === "expenses" || id === "gap" ? delta < 0n : delta > 0n;
  const unsafe =
    row &&
    (id === "gap"
      ? row.value > 0n
      : (id === "lowest" || id === "closing") && row.value < ctx.l.reserve);
  return (
    <div
      className={cn(
        "@container/value min-w-0",
        !grouped && "rounded-2xl border border-border/80 bg-card/70 p-4",
      )}
      data-metric={id}
    >
      <div
        className={cn(
          "text-xs text-balance text-muted-foreground",
          grouped && "@max-[7rem]/value:min-h-8",
        )}
      >
        {metricLabels[id]}
      </div>
      {row ? (
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
          <span
            className={cn(
              "text-[clamp(0.9375rem,10cqi,1.375rem)] font-medium tracking-tight wrap-anywhere",
              unsafe && "bad",
            )}
          >
            <AnimatedAmount text={formatAmount(row.value, row.currency)} />
          </span>
          {delta !== 0n && (
            <span
              className={cn(
                "inline-flex items-center text-xs",
                favorable ? "good" : "text-muted-foreground",
              )}
              title="Change from original"
            >
              <span className="sr-only">Change from original </span>
              {delta > 0n ? (
                <ArrowUpRight className="size-3.5" />
              ) : (
                <ArrowDownRight className="size-3.5" />
              )}
              {delta > 0n ? "+" : ""}
              {formatAmount(delta, row.currency)}
            </span>
          )}
        </div>
      ) : (
        <div className="mt-1 text-xs text-warning-foreground wrap-anywhere">
          {result.blocked}
        </div>
      )}
      {row?.detail && (
        <div className="mt-1 text-xs text-muted-foreground">{row.detail}</div>
      )}
    </div>
  );
}

export function DataView({
  dataset,
  kind,
  id,
  onKind,
}: {
  dataset: Dataset;
  kind: ChartStyle;
  id?: string;
  onKind?: (kind: ChartStyle) => void;
}) {
  const ctx = useWork();
  const { filter } = useContext(Filters);
  const grouped = useContext(Grouped);
  const { rows, blocked, note } = dashboardData(ctx, dataset, filter);
  const mixed = rows.some((row) => row.currency !== rows[0].currency);
  const today = useContext(TodayBoard);
  const styles = chartOptions[dataset];
  const title = seriesLabels[dataset];
  const switcher =
    styles.length > 1 && !mixed ? (
      <ChoiceMenu
        value={kind}
        items={styles.map((value) => ({ value, label: chartLabels[value] }))}
        trigger={
          <Button
            size="xs"
            variant="ghost-muted"
            aria-label={title + " · " + chartLabels[kind]}
          >
            {kind === "table" ? <TableProperties /> : <ChartNoAxesCombined />}
            {chartLabels[kind]}
            <ChevronDown />
          </Button>
        }
        onChange={(next) => {
          if (onKind) return onKind(next);
          if (today) return today.choose(dataset, next);
          if (!id || kind === next) return;
          const code = validate(
            id + ' = Chart("' + dataset + '", "' + next + '")',
            ctx.t.code,
          );
          if (code) ctx.update({ code });
        }}
      />
    ) : null;
  const body = (
    <>
      {blocked ? (
        <div
          role="status"
          className="text-sm text-warning-foreground wrap-anywhere"
        >
          {blocked}
        </div>
      ) : !rows.length ? (
        <div className="flex min-h-24 items-center justify-center text-sm text-muted-foreground">
          {dataset === "renewals"
            ? "No matching renewals"
            : "No entries for this view"}
        </div>
      ) : (
        <Chart
          kind={kind}
          rows={rows}
          reserve={dataset === "balances" ? ctx.l.reserve : undefined}
          onDay={filter.status === "all" ? ctx.show : undefined}
        />
      )}
      {note && (dataset === "accounts" || dataset === "coverage") && (
        <div className="mt-2 text-xs text-muted-foreground">{note}</div>
      )}
    </>
  );
  return grouped ? (
    <div className="min-w-0 space-y-3" data-series={dataset}>
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h4 className="text-[13px] font-medium">{title}</h4>
        {switcher}
      </div>
      {body}
    </div>
  ) : (
    <Card
      title={title}
      data-series={dataset}
      actions={switcher}
      className="min-w-0 !mb-0 p-4 sm:p-4 [&_[data-slot=card-header]]:gap-1"
    >
      {body}
    </Card>
  );
}

function ProgramView({ code, summary }: { code: string; summary?: string }) {
  const today = useContext(TodayBoard);
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button
        variant="ghost-muted"
        size="xs"
        className="min-h-10"
        onClick={() => setOpen(true)}
      >
        <Braces />
        View layout
      </Button>
      <DialogPopup className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Layout program</DialogTitle>
          <DialogDescription>
            {today
              ? "Daykeel builds this dashboard on your device from your ledger. Chart changes here only affect Today."
              : summary
                ? "The AI picked the controls for your question. Daykeel calculates the amounts on your device. This OpenUI program includes any changes you made."
                : "This OpenUI dashboard uses your local ledger. The program includes any chart changes you made."}
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 overflow-auto px-5 pb-5">
          {summary && <p className="mb-3 text-sm font-medium">{summary}</p>}
          <pre className="rounded-xl border border-border/60 bg-muted/40 p-3 font-mono text-xs leading-relaxed break-words whitespace-pre-wrap select-text">
            {code}
          </pre>
        </div>
      </DialogPopup>
    </Dialog>
  );
}

// Follow the same resolved program as the renderer, never raw model tokens.
// The program stays inspectable after local edits, including chart changes.
export function PlanLayout({
  code,
  streaming,
}: {
  code: string;
  streaming: boolean;
}) {
  const { brief, full } = useMemo(() => layoutSummary(code), [code]);
  return (
    <div
      data-plan-layout={streaming ? "streaming" : "ready"}
      className="mt-3 flex min-h-10 items-center gap-2 text-xs text-muted-foreground"
    >
      {streaming ? (
        <Spinner size="sm" className="shrink-0" />
      ) : (
        <PanelsTopLeft className="size-3.5 shrink-0" />
      )}
      <div className="min-w-0 flex-1">
        <div className="font-medium text-secondary-label">
          {streaming ? "Building with OpenUI" : "OpenUI · Local calculations"}
        </div>
        <div className="truncate" title={full}>
          {brief}
        </div>
      </div>
      {!streaming && <ProgramView code={code} summary={full} />}
    </div>
  );
}

function Dashboard({ children }: { children: ReactNode }) {
  const { t } = useWork();
  const today = useContext(TodayBoard);
  const [filter, change] = useState<DashboardFilter>(all);
  return (
    <Filters.Provider value={{ filter, change }}>
      <div
        data-slot="dashboard"
        aria-label="Financial dashboard"
        role="region"
        className="mb-4 flex min-w-0 flex-col gap-3"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="inline-flex items-center gap-2 text-base font-semibold tracking-tight">
            <LayoutDashboard className="size-4 text-icon-muted" />
            Dashboard
          </h2>
          {(today || !t.generated) && (
            <ProgramView code={today?.program ?? t.code} />
          )}
        </div>
        {children}
      </div>
    </Filters.Provider>
  );
}

function Summary({ children, count }: { children: ReactNode; count: number }) {
  const grouped = useContext(Grouped);
  return (
    <Grouped.Provider value={true}>
      <div
        className={cn(
          "grid min-w-0 gap-y-3 [&>*]:border-dotted [&>*]:border-border [&>*]:px-2 sm:[&>*]:px-3",
          !grouped &&
            "rounded-2xl border border-border/80 bg-card/70 px-2 py-3.5",
          count === 1
            ? "grid-cols-1"
            : count === 3
              ? "grid-cols-3 [&>*:not(:first-child)]:border-l @max-[19rem]:grid-cols-1 @max-[19rem]:[&>*]:border-0"
              : count === 4
                ? "grid-cols-2 [&>*:nth-child(even)]:border-l @min-[32rem]:grid-cols-4 @min-[32rem]:[&>*:nth-child(3)]:border-l"
                : "grid-cols-2 [&>*:nth-child(2)]:border-l",
        )}
      >
        {children}
      </div>
    </Grouped.Provider>
  );
}
function FormPanel({ fields }: { fields: typeof allFields }) {
  const { l, t } = useWork();
  const grouped = useContext(Grouped);
  const form = (
    <DashboardForm
      key={[t.id, l.revision, ...fields].join("/")}
      fields={fields}
    />
  );
  return grouped ? (
    form
  ) : (
    <Card title="Try a scenario" className="min-w-0 !mb-0">
      {form}
    </Card>
  );
}

// Keep the schema acyclic. The same statement references are materialized
// by the streaming runtime, including children added in later patches.
const metric = defineComponent({
  name: "Metric",
  description: "An account metric",
  props: z.object({ id: z.enum(keys(metricLabels)) }),
  component: ({ props }) => <MetricValue id={props.id} />,
});
const chart = defineComponent({
  name: "Chart",
  description: "Bound chart or table",
  props: z.object({
    dataset: z.enum(keys(seriesLabels)),
    kind: z.enum(keys(chartLabels)),
  }),
  component: ({ props, statementId }) => (
    <DataView {...props} id={statementId} />
  ),
});
const filters = defineComponent({
  name: "FilterBar",
  description: "Dashboard-wide filters",
  props: z.object({ fields: z.array(z.enum(filterIds)) }),
  component: ({ props }) => <FilterBar fields={props.fields} />,
});
const form = defineComponent({
  name: "Form",
  description: "Local scenario inputs",
  props: z.object({ fields: z.array(z.enum(allFields)) }),
  component: ({ props }) => <FormPanel fields={props.fields} />,
});
const row = defineComponent({
  name: "Row",
  description: "A compact metric row",
  props: z.object({ items: z.array(metric.ref) }),
  component: ({ props, renderNode }) => (
    <Summary count={props.items.length}>{renderNode(props.items)}</Summary>
  ),
});
const title = z.enum(keys(headings));
const card = defineComponent({
  name: "Card",
  description: "A titled group",
  props: z.object({
    title,
    items: z.array(z.union([row.ref, metric.ref, chart.ref, form.ref])),
  }),
  component: ({ props, renderNode }) => (
    <Card title={headings[props.title]} className="min-w-0 !mb-0">
      <Grouped.Provider value={true}>
        <div className="@container flex min-w-0 flex-col gap-4">
          {renderNode(props.items)}
        </div>
      </Grouped.Provider>
    </Card>
  ),
});
const grid = defineComponent({
  name: "Grid",
  description: "Responsive chart grid",
  props: z.object({
    items: z.array(z.union([card.ref, chart.ref, metric.ref])),
  }),
  component: ({ props, renderNode }) => (
    <div className="grid min-w-0 grid-cols-1 gap-3 @min-[38rem]:grid-cols-2 @min-[38rem]:[&>:last-child:nth-child(odd)]:col-span-2">
      <LayoutTransition items={props.items} renderNode={renderNode} />
    </div>
  ),
});
const section = defineComponent({
  name: "Section",
  description: "Dashboard section",
  props: z.object({
    title,
    items: z.array(
      z.union([grid.ref, row.ref, card.ref, metric.ref, chart.ref, form.ref]),
    ),
  }),
  component: ({ props, renderNode }) => (
    <section className="flex min-w-0 flex-col gap-3">
      <h3 className="mt-1 text-sm font-medium">{headings[props.title]}</h3>
      <LayoutTransition items={props.items} renderNode={renderNode} />
    </section>
  ),
});
export const board = defineComponent({
  name: "Dashboard",
  description: "A financial dashboard",
  props: z.object({
    items: z.array(
      z.union([
        section.ref,
        grid.ref,
        row.ref,
        card.ref,
        metric.ref,
        chart.ref,
        form.ref,
        filters.ref,
      ]),
    ),
  }),
  component: ({ props, renderNode }) => (
    <Dashboard
      key={JSON.stringify(
        props.items.find((item) => item.typeName === "FilterBar")?.props,
      )}
    >
      <LayoutTransition items={props.items} renderNode={renderNode} />
    </Dashboard>
  ),
});
export const widgets = [
  board,
  section,
  grid,
  card,
  metric,
  row,
  chart,
  form,
  filters,
];
