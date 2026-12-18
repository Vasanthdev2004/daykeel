"use client";

import NumberFlow, { useCanAnimate } from "@number-flow/react";
import { cn } from "../shell/lib/utils";

const roll = { duration: 180, easing: "cubic-bezier(.2,0,0,1)" };
const fade = { duration: 100, easing: "ease-out" };

// The ledger already chose the sign, prefix, grouping and minor-unit precision.
// Pass the magnitude as a decimal string. Long figures need normal line wrapping.
const amount =
  /^([+−-]?)([A-Z]{3} |[A-Z]{0,2}[$€¥£₹₩])(0|[1-9]\d{0,2}(?:,\d{3})*)(\.\d{1,4})?$/;

export function flowParts(text: string) {
  if (text.length > 13) return;
  const match = amount.exec(text);
  if (!match) return;
  const [, sign, currency, whole, fraction = ""] = match;
  const value = (whole.replaceAll(",", "") + fraction) as `${number}`;
  const places = fraction ? fraction.length - 1 : 0;
  return {
    currency,
    value,
    prefix: sign + currency,
    format: { minimumFractionDigits: places, maximumFractionDigits: places },
  };
}

function rolling(event: CustomEvent) {
  if (event.currentTarget instanceof HTMLElement)
    event.currentTarget.toggleAttribute(
      "data-rolling",
      event.type === "animationsstart",
    );
}

export function AnimatedAmount({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  const supported = useCanAnimate();
  const parts = supported && flowParts(text);
  if (!parts) return <span className={className}>{text}</span>;

  return (
    <span className={cn("relative inline-block tabular-nums", className)}>
      {/* The original text sets the width and remains the only accessible value.
          Replace its pixels only while NumberFlow is actively transitioning. */}
      <NumberFlow
        key={parts.currency}
        aria-hidden="true"
        className="peer pointer-events-none absolute start-0 top-1/2 -translate-y-1/2 opacity-0 select-none data-rolling:opacity-100"
        locales="en-US"
        value={parts.value}
        prefix={parts.prefix}
        format={parts.format}
        transformTiming={roll}
        opacityTiming={fade}
        onAnimationsStart={rolling}
        onAnimationsFinish={rolling}
      />
      <span className="peer-data-rolling:opacity-0">{text}</span>
    </span>
  );
}
