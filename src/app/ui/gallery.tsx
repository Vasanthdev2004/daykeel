"use client";
import { useLayoutEffect, useState } from "react";
import {
  Copy,
  ChartSpline,
  Table2,
  Ellipsis,
  Moon,
  Sun,
  Check,
  RotateCcw,
  Info,
} from "lucide-react";
import {
  SettingsSection,
  SettingsRow,
} from "@/shell/components/settings/settingsLayout";
import { Button, type ButtonVariant } from "@/shell/components/ui/button";
import { ActionButton } from "@/shell/components/ui/action-button";
import { TooltipProvider } from "@/shell/components/ui/tooltip";
import { UsageProviderChart } from "@/shell/components/usage/UsageProviderChart";
import { Slider } from "@/shell/components/ui/slider";
import { ViewSwitch } from "@/visuals/charts/ViewSwitch";
import { balanceOn, forecast } from "@/lib/forecast";
import { sample } from "@/lib/ledger";
import { original, tryDate } from "@/lib/scenarios";
import { money } from "@/lib/money";
import { Badge } from "@/shell/components/ui/badge";
import { Card } from "@/shell/components/ui/card";
import {
  Menu,
  MenuTrigger,
  MenuPopup,
  MenuItem,
} from "@/shell/components/ui/menu";
import { Input } from "@/shell/components/ui/input";
import { ChoiceSelect } from "@/shell/components/ui/choices";
import { ToggleGroup, Toggle } from "@/shell/components/ui/toggle-group";
import { Switch } from "@/shell/components/ui/switch";
import { Checkbox } from "@/shell/components/ui/checkbox";
import { Alert, AlertTitle, AlertDescription } from "@/shell/components/ui/alert";
import {
  NumberField,
  NumberFieldGroup,
  NumberFieldInput,
  NumberFieldDecrement,
  NumberFieldIncrement,
} from "@/shell/components/ui/number-field";

const variants: ButtonVariant[] = [
  "default",
  "secondary",
  "outline",
  "ghost",
  "ghost-muted",
  "glass",
  "link",
  "destructive",
  "destructive-outline",
  "warning-outline",
];
const states = ["secondary", "success", "warning", "error", "info"] as const;
const sizes = ["xs", "sm", "default", "lg", "sm-pill"] as const;
const buttonMarkup = (variant: ButtonVariant, size: string) =>
  '<Button variant="' + variant + '" size="' + size + '">Review</Button>';

export function ComponentGallery() {
  const [day, setDay] = useState(7);
  const [invoice, setInvoice] = useState(19);
  const [showOriginal, setShowOriginal] = useState(true);
  const [view, setView] = useState<"chart" | "table">("chart");
  const ledger = sample("Studio");
  const plan = original(ledger);
  const projected = forecast(ledger, tryDate(plan, "invoice", invoice));
  const baseline = forecast(ledger, plan);
  const [dark, setDark] = useState(true);
  const [variant, choose] = useState<ButtonVariant>("outline");
  const [size, setSize] = useState<(typeof sizes)[number]>("sm");
  const [enabled, setEnabled] = useState(true);
  const [title, setTitle] = useState("Cash timeline");
  const [status, setStatus] = useState("");
  const markup = buttonMarkup(variant, size);
  useLayoutEffect(() => {
    const root = document.documentElement;
    const previous = root.classList.contains("dark");
    root.classList.toggle("dark", dark);
    return () => {
      root.classList.toggle("dark", previous);
    };
  }, [dark]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(markup);
      setStatus("Copied");
    } catch {
      setStatus("Select the example to copy it manually.");
    }
  }
  return (
    <TooltipProvider>
      <main className="mx-auto max-w-3xl space-y-7 px-4 py-8 sm:px-8">
        <header className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-lg font-semibold">What If components</h1>
            <p className="text-sm text-muted-foreground">
              Shared controls, charts and decision cards
            </p>
          </div>
          <ActionButton
            aria-label="Toggle preview theme"
            size="icon"
            variant="outline"
            onClick={() => setDark(!dark)}
          >
            {dark ? <Sun /> : <Moon />}
          </ActionButton>
        </header>
        <Card
          title="Buttons"
          badge="Button"
          actions={
            <ChoiceSelect<(typeof sizes)[number]>
              label="Button size"
              value={size}
              items={sizes.map((value) => ({ value, label: value }))}
              compact
              onChange={(next) => {
                setSize(next);
                setStatus("");
              }}
            />
          }
        >
          <p className="mb-3 text-sm text-muted-foreground">
            Select a variant to get its JSX.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {variants.map((v) => (
              <Button
                key={v}
                variant={v}
                size={size}
                aria-pressed={variant === v}
                onClick={() => {
                  choose(v);
                  setStatus("");
                }}
              >
                {v}
              </Button>
            ))}
          </div>
          <div className="mt-5 flex min-w-0 items-center gap-2 rounded-lg bg-muted/60 px-3 py-2">
            <code className="min-w-0 flex-1 text-xs break-all select-all">
              {markup}
            </code>
            <ActionButton aria-label="Copy JSX" onClick={copy}>
              {status === "Copied" ? <Check /> : <Copy />}
            </ActionButton>
          </div>
          {status && (
            <p role="status" className="mt-2 text-xs text-muted-foreground">
              {status}
            </p>
          )}
        </Card>
        <SettingsSection
          title="Settings rows"
          description="Edit the sample card below. These controls are local to this page."
        >
          <SettingsRow
            title="Card title"
            control={
              <Input
                aria-label="Card title"
                size="sm"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            }
          />
          <SettingsRow
            title="Show status badges"
            control={
              <Switch
                aria-label="Show status badges"
                checked={enabled}
                onCheckedChange={setEnabled}
              />
            }
          />
          <SettingsRow
            title="Color scheme"
            control={
              <ToggleGroup
                aria-label="Color scheme"
                value={[dark ? "dark" : "light"]}
                onValueChange={(v) => {
                  if (v[0]) setDark(v[0] === "dark");
                }}
              >
                <Toggle value="dark">Dark</Toggle>
                <Toggle value="light">Light</Toggle>
              </ToggleGroup>
            }
          />
        </SettingsSection>
        <Card
          title={title || "Untitled"}
          badge="Plan"
          actions={
            <Menu>
              <MenuTrigger
                render={
                  <Button
                    size="icon-xs"
                    variant="outline"
                    aria-label="Example actions"
                  />
                }
              >
                <Ellipsis />
              </MenuTrigger>
              <MenuPopup align="end">
                <MenuItem
                  onClick={() => {
                    setTitle("Cash timeline");
                    setEnabled(true);
                  }}
                >
                  <RotateCcw />
                  Reset card
                </MenuItem>
              </MenuPopup>
            </Menu>
          }
        >
          {enabled && (
            <div className="mb-4 flex flex-wrap gap-2">
              {states.map((state) => (
                <Badge variant={state} key={state}>
                  {state}
                </Badge>
              ))}
            </div>
          )}
          <Alert variant="info">
            <Info />
            <AlertTitle>Example card</AlertTitle>
            <AlertDescription>
              Use the action menu to restore this example.
            </AlertDescription>
          </Alert>
        </Card>
        <SettingsSection title="Form controls">
          <SettingsRow
            title="Include original plan"
            control={
              <Checkbox
                aria-label="Include original plan"
                checked={showOriginal}
                onCheckedChange={setShowOriginal}
              />
            }
          />
          <SettingsRow
            title="Balance date"
            description={"March " + day}
            control={
              <NumberField
                value={day}
                onValueChange={(value) => {
                  if (value != null) setDay(value);
                }}
                min={1}
                max={31}
                className="max-w-40"
                size="sm"
              >
                <NumberFieldGroup>
                  <NumberFieldDecrement aria-label="Subtract a day" />
                  <NumberFieldInput aria-label="Days" />
                  <NumberFieldIncrement aria-label="Add a day" />
                </NumberFieldGroup>
              </NumberField>
            }
          />
          <SettingsRow
            title="Invoice date"
            description={"March " + invoice}
            onReset={invoice === 19 ? undefined : () => setInvoice(19)}
            resetLabel="Reset invoice date"
          >
            <Slider
              label="Preview invoice date"
              min={1}
              max={31}
              value={invoice}
              marker={{ value: 12, label: "Rent · Mar 12" }}
              format={(d) => "Mar " + d}
              onChange={setInvoice}
            />
          </SettingsRow>
        </SettingsSection>
        {!projected.blocked && !baseline.blocked && (
          <article className="finance">
            <Card
              title="Balance preview"
              actions={
                <ViewSwitch
                  label="Preview mode"
                  value={view}
                  onChange={setView}
                  options={[
                    { value: "chart", label: "Chart", icon: <ChartSpline /> },
                    {
                      value: "table",
                      label: "Daily balances",
                      icon: <Table2 />,
                    },
                  ]}
                />
              }
            >
              <p aria-live="polite" className="text-muted-foreground">
                March {day} ·{" "}
                <strong className="text-foreground tabular-nums">
                  {money(balanceOn(projected.series, day))}
                </strong>
              </p>
              <UsageProviderChart
                projected={projected.series}
                original={showOriginal ? baseline.series : undefined}
                reserve={ledger.reserve}
                show={setDay}
                table={view === "table"}
              >
                {() => null}
              </UsageProviderChart>
            </Card>
          </article>
        )}
      </main>
    </TooltipProvider>
  );
}
