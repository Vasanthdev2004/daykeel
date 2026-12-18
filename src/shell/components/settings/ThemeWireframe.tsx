/* Adapted from apps/web/src/components/settings/{ThemeWireframe,ThemeSettings}.tsx
   @ 0cf50e1. MIT, see LICENSE.shell. */
"use client";
import { cn } from "../../lib/utils";

type Mode = "light" | "dark" | "system";
const previews = {
  light: {
    canvas: "var(--color-zinc-25)",
    sidebar: "var(--color-zinc-50)",
    surface: "var(--color-white)",
    accentSurface: "var(--color-zinc-200)",
    messageSurface: "var(--color-zinc-300)",
    messageAction: "var(--color-zinc-800)",
  },
  dark: {
    canvas: "var(--color-black)",
    sidebar: "var(--color-neutral-900)",
    surface: "var(--color-neutral-900)",
    accentSurface: "var(--color-neutral-700)",
    messageSurface: "var(--color-neutral-700)",
    messageAction: "var(--color-neutral-100)",
  },
};
type ThemeCardPreviewColors = (typeof previews)[keyof typeof previews];

function ThemeWireframePane({
  colors,
  clip,
}: {
  colors: ThemeCardPreviewColors;
  clip?: "left" | "right" | undefined;
}) {
  const line = "rgb(127 127 127 / 0.25)";
  return (
    <span
      className="absolute inset-0"
      style={
        clip === undefined
          ? undefined
          : {
              clipPath:
                clip === "left"
                  ? "polygon(0 0, calc(50% - 1px) 0, calc(50% - 1px) 100%, 0 100%)"
                  : "polygon(calc(50% + 1px) 0, 100% 0, 100% 100%, calc(50% + 1px) 100%)",
            }
      }
    >
      <span
        className="absolute inset-0"
        style={{ backgroundColor: colors.canvas }}
      />
      <span
        className="absolute inset-y-0 left-0 w-[22%]"
        style={{
          backgroundColor: colors.sidebar,
          boxShadow: `inset -1px 0 0 ${line}`,
        }}
      />

      <span
        className="absolute left-[3%] top-[8%] h-[8%] w-[16%] rounded-md"
        style={{
          backgroundColor: colors.surface,
          boxShadow: `inset 0 0 0 1px ${line}`,
        }}
      />
      <span
        className="absolute left-[3%] top-[22%] h-[7%] w-[16%] rounded-md"
        style={{ backgroundColor: colors.accentSurface }}
      />
      <span
        className="absolute left-[3%] top-[32%] h-[7%] w-[16%] rounded-md"
        style={{ backgroundColor: colors.messageSurface, opacity: 0.7 }}
      />
      <span
        className="absolute left-[3%] top-[42%] h-[7%] w-[16%] rounded-md"
        style={{ backgroundColor: colors.messageSurface, opacity: 0.5 }}
      />

      <span
        className="absolute right-[28%] top-[11%] h-[9%] w-[24%] rounded-lg"
        style={{ backgroundColor: colors.messageSurface }}
      />
      <span
        className="absolute left-[27%] top-[28%] h-[5%] w-[34%] rounded-sm"
        style={{ backgroundColor: line }}
      />
      <span
        className="absolute left-[27%] top-[38%] h-[5%] w-[26%] rounded-sm"
        style={{ backgroundColor: line }}
      />

      <span
        className="absolute bottom-[8%] left-[26%] right-[6%] flex h-[15%] items-center justify-between rounded-md px-1"
        style={{
          backgroundColor: colors.surface,
          boxShadow: `inset 0 0 0 1px ${line}`,
        }}
      >
        <span
          className="block h-[26%] w-[34%] rounded-full"
          style={{ backgroundColor: line, opacity: 0.7 }}
        />
        <span
          className="block aspect-square h-[58%] rounded-full"
          style={{ backgroundColor: colors.messageAction }}
        />
      </span>

      <span
        className="absolute right-[5%] top-[8%] h-[46%] w-[20%] rounded-lg"
        style={{
          backgroundColor: colors.surface,
          boxShadow: `inset 0 0 0 1px ${line}, 0 2px 5px rgb(0 0 0 / 0.14)`,
        }}
      >
        {[0, 1, 2].map((row) => (
          <span
            className="absolute left-[11%] right-[11%] flex items-center gap-1"
            key={row}
            style={{ top: `${10 + row * 30}%`, height: "20%" }}
          >
            <span
              className="block aspect-square h-[26%] rounded-full"
              style={{
                backgroundColor:
                  row === 0
                    ? "var(--success-foreground)"
                    : row === 1
                      ? colors.messageAction
                      : "var(--warning-foreground)",
                opacity: 0.55,
              }}
            />
            <span
              className="block h-[30%] w-[52%] rounded-sm"
              style={{ backgroundColor: line }}
            />
          </span>
        ))}
      </span>
    </span>
  );
}

function ThemeWireframe({
  className,
  panes,
}: {
  className?: string;
  panes: ReadonlyArray<{
    colors: ThemeCardPreviewColors;
    clip?: "left" | "right";
  }>;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "relative block w-full overflow-hidden rounded-lg border border-border/60",
        className,
      )}
    >
      {panes.map((pane) => (
        <ThemeWireframePane
          clip={pane.clip}
          colors={pane.colors}
          key={pane.clip ?? "pane"}
        />
      ))}
    </span>
  );
}

export function ThemeModeTiles({
  value,
  onChange,
}: {
  value: Mode;
  onChange: (mode: Mode) => void;
}) {
  return (
    <div
      aria-label="Appearance mode"
      className="grid w-full grid-cols-3 gap-2 pt-3 pb-2 sm:gap-3"
      role="group"
    >
      {(["system", "light", "dark"] as const).map((mode) => {
        const isActive = value === mode;
        return (
          <button
            aria-label={
              mode === "system"
                ? "Follow the system appearance"
                : mode === "light"
                  ? "Use light mode"
                  : "Use dark mode"
            }
            aria-pressed={isActive}
            className={cn(
              "flex cursor-pointer flex-col items-stretch gap-1.5 rounded-xl border p-1.5 sm:p-2 outline-none transition-colors focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring",
              isActive
                ? "border-transparent bg-accent/30 ring-2 ring-inset ring-primary forced-colors:bg-[Highlight]"
                : "border-border/70 bg-card/60 hover:bg-accent/50",
            )}
            key={mode}
            onClick={() => onChange(mode)}
            type="button"
          >
            <ThemeWireframe
              className="aspect-[4/3] max-h-32"
              panes={
                mode === "system"
                  ? [
                      { clip: "left", colors: previews.light },
                      { clip: "right", colors: previews.dark },
                    ]
                  : [{ colors: previews[mode] }]
              }
            />
            <span
              className={cn(
                "flex items-center justify-center text-xs font-medium",
                isActive ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {mode === "system"
                ? "System"
                : mode === "light"
                  ? "Light"
                  : "Dark"}
            </span>
          </button>
        );
      })}
    </div>
  );
}
