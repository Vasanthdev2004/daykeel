"use client";

// Small interactive parts: a figure that counts up when it scrolls into view (NumberFlow), the
// questions accordion and the copy button on the terminal.
import { useEffect, useRef, useState } from "react";
import NumberFlow from "@number-flow/react";

export function Stat({ value, label }: { value: number; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(value);
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setShown(value);
        io.disconnect();
      },
      { threshold: 0.5 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [value]);
  return (
    <div className="v-stat" ref={ref}>
      <span className="v-stat__n v-display">
        <span className="v-sr">{value}</span>
        <NumberFlow
          value={shown}
          aria-hidden="true"
          transformTiming={{ duration: 1300, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" }}
          spinTiming={{ duration: 1500, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" }}
        />
      </span>
      <span className="v-stat__l">{label}</span>
    </div>
  );
}

export function Faq({ items }: { items: [string, string][] }) {
  const [open, setOpen] = useState(0);
  return (
    <div className="v-faq" data-stagger="">
      {items.map(([q, a], i) => {
        const on = open === i;
        return (
          <div className={on ? "v-faq__item is-on" : "v-faq__item"} key={q}>
            <h3>
              <button type="button" id={`faq-b-${i}`} aria-expanded={on} aria-controls={`faq-p-${i}`} onClick={() => setOpen(on ? -1 : i)}>
                <span className="v-mono">{String(i + 1).padStart(2, "0")}</span>
                <span>{q}</span>
                <i aria-hidden="true" />
              </button>
            </h3>
            <div className="v-faq__panel" id={`faq-p-${i}`} role="region" aria-labelledby={`faq-b-${i}`} inert={!on}>
              <div>
                <p>{a}</p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function CopyCmd({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="v-copy"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          window.setTimeout(() => setDone(false), 1600);
        } catch {
          /* clipboard blocked: the commands stay selectable */
        }
      }}
    >
      {done ? "Copied" : "Copy commands"}
    </button>
  );
}
