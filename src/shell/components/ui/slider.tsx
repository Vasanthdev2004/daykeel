/* Adapted from Thesys packages/libraries/intelligent-ui/src/components/Slider
 * and packages/libraries/dashboard/src/components/metrics/Goal @ ddaec48
 * and apps/web/src/index.css (.settings-slider) @ 0cf50e1.
 * MIT, see LICENSE.visuals and LICENSE.shell. */
"use client";

import { Slider as SliderPrimitive } from "@base-ui/react/slider";
import { useState } from "react";

type SliderMark = { value: number; label: string };

/** Slider marks and formatted values share the settings track and thumb. */
export function Slider({
  label,
  value,
  min = 0,
  max,
  step = 1,
  marker,
  goal = false,
  format,
  onChange,
  onDragStart,
  onDragEnd,
}: {
  label: string;
  value: number;
  min?: number;
  max: number;
  step?: number;
  marker?: SliderMark;
  goal?: boolean;
  format: (value: number) => string;
  onChange: (value: number) => void;
  onDragStart?: () => void;
  onDragEnd?: () => void;
}) {
  // A typed value can extend the scale. Keep the track stable as it is dragged back.
  const [dragMax, setDragMax] = useState<number | null>(null);
  const upper = dragMax ?? Math.max(max, value);
  // Give a nearby named mark priority over an endpoint on narrow tracks.
  const position = (value: number) => (value - min) / (upper - min);
  // The thumb is inset by its radius at either end of the control.
  const offset = (at: number) => `calc(0.5rem + (100% - 1rem) * ${at})`;
  const target =
    marker && marker.value >= min && marker.value <= upper ? marker : null;
  // The dashboard goal uses a second texture between the value and its
  // target. Use the same thumb inset for both ends of that interval.
  const gap = goal && target && value < target.value;
  const marks: SliderMark[] = [];
  if (!target || position(target.value) > 0.15)
    marks.push({ value: min, label: format(min) });
  if (target) marks.push(target);
  if (!target || position(target.value) < 0.75)
    marks.push({ value: upper, label: format(upper) });
  return (
    <SliderPrimitive.Root<number>
      data-slot="slider"
      className="flex min-w-0 flex-col"
      value={value}
      min={min}
      max={upper}
      step={step}
      largeStep={step * 10}
      thumbAlignment="edge"
      onValueChange={onChange}
    >
      <SliderPrimitive.Control
        data-slot="slider-control"
        className="group/slider relative flex h-10 w-full cursor-pointer touch-none items-center select-none pointer-coarse:h-11"
        onPointerDownCapture={(event) => {
          if (event.button !== 0 || !event.isPrimary) return;
          setDragMax(upper);
          onDragStart?.();
        }}
        onLostPointerCapture={() => {
          setDragMax(null);
          onDragEnd?.();
        }}
      >
        <SliderPrimitive.Track
          data-slot="slider-track"
          className="h-1.5 w-full overflow-hidden rounded-full bg-muted-foreground/22 inset-ring inset-ring-border/55 forced-colors:border"
        >
          <SliderPrimitive.Indicator className="h-full rounded-full bg-primary forced-colors:bg-[Highlight]" />
        </SliderPrimitive.Track>
        {goal && target && (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-x-2 h-1.5"
          >
            {gap && (
              <span
                className="absolute inset-y-0"
                style={{
                  left: position(value) * 100 + "%",
                  width: (position(target.value) - position(value)) * 100 + "%",
                  background:
                    "repeating-linear-gradient(-55deg, transparent 0 2px, var(--red) 2px 4px)",
                }}
              />
            )}
            <span
              className="absolute -inset-y-[3px] -ml-px w-0.5 rounded-sm bg-foreground"
              style={{ left: position(target.value) * 100 + "%" }}
            />
          </span>
        )}
        <SliderPrimitive.Thumb
          data-slot="slider-thumb"
          aria-label={label}
          aria-valuetext={format(value)}
          className="size-4 rounded-full border-2 border-primary bg-background shadow-xs transition-[scale,box-shadow] duration-120 group-hover/slider:scale-[1.08] group-hover/slider:shadow-sm group-active/slider:scale-[0.94] has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2 has-focus-visible:ring-offset-background forced-colors:border-[ButtonText]"
        />
        {target && !goal && (
          <span
            aria-hidden
            className="pointer-events-none absolute bottom-1 h-1.5 w-px bg-muted-foreground"
            style={{ left: offset(position(target.value)) }}
          />
        )}
      </SliderPrimitive.Control>
      {!goal && (
        <div
          data-slot="slider-marks"
          className="relative -mt-0.5 h-4.5 text-[11px]/4.5 tabular-nums text-muted-foreground"
          aria-hidden
        >
          {marks.map((mark) => {
            const at = position(mark.value);
            return (
              <span
                key={mark.value}
                className="absolute top-0 -translate-x-1/2 whitespace-nowrap data-[edge=start]:-translate-x-2 data-[edge=end]:translate-x-[calc(-100%+0.5rem)]"
                data-edge={
                  at <= 0.04 ? "start" : at >= 0.96 ? "end" : undefined
                }
                style={{ left: offset(at) }}
              >
                {mark.label}
              </span>
            );
          })}
        </div>
      )}
    </SliderPrimitive.Root>
  );
}
