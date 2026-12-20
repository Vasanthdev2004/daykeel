import { useRef, type PointerEvent } from "react";

// A vertical pan over a chart belongs to the scroll container. Wait for a tap
// or a horizontal drag before committing a selection or pausing playback.
// Use literal [touch-action:pan-y] on both charts. The variable-based
// touch-pan-y utility falls back to auto in Android WebView 113.
export function useChartTouch(
  select: (event: PointerEvent<HTMLDivElement>) => void,
) {
  const start = useRef<{
    id: number;
    x: number;
    y: number;
    dragging: boolean;
  } | null>(null);
  return {
    down(event: PointerEvent<HTMLDivElement>) {
      if (!event.isPrimary) return;
      start.current = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        dragging: false,
      };
    },
    move(event: PointerEvent<HTMLDivElement>) {
      const origin = start.current;
      if (!origin || event.pointerId !== origin.id) return;
      if (!origin.dragging) {
        const dx = Math.abs(event.clientX - origin.x);
        const dy = Math.abs(event.clientY - origin.y);
        if (Math.max(dx, dy) < 7) return;
        if (dy >= dx) {
          start.current = null;
          return;
        }
        origin.dragging = true;
      }
      select(event);
    },
    up(event: PointerEvent<HTMLDivElement>) {
      if (start.current?.id !== event.pointerId) return;
      start.current = null;
      select(event);
    },
    cancel(event: PointerEvent<HTMLDivElement>) {
      if (start.current?.id === event.pointerId) start.current = null;
    },
  };
}
