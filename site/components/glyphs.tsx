// Interface glyphs for the rebuilt app UI: simple 16px line drawings in the text colour, standing in
// for the app's own Lucide icons (ISC). They are parts of a drawn window, always aria-hidden.
import type { ReactNode } from "react";

function G({ children, size = 14 }: { children: ReactNode; size?: number }) {
  return (
    <svg
      className="dk-g"
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const Chat = () => (
  <G>
    <path d="M2.5 3.5h8v6h-5l-3 2.5z" />
    <path d="M10.5 6h3v6l-2-1.5H7v-1" />
  </G>
);
export const Pencil = () => (
  <G>
    <path d="M3 13l.6-2.6L10.8 3.2l2 2-7.2 7.2z" />
    <path d="M9.6 4.4l2 2" />
  </G>
);
export const Search = () => (
  <G>
    <circle cx="7" cy="7" r="4.2" />
    <path d="M10.2 10.2 13.5 13.5" />
  </G>
);
export const Folder = () => (
  <G>
    <path d="M2 4.2c0-.6.4-1 1-1h3l1.4 1.6H13c.6 0 1 .4 1 1v6.4c0 .6-.4 1-1 1H3c-.6 0-1-.4-1-1z" />
  </G>
);
export const Upload = () => (
  <G>
    <path d="M8 10.5V3M5 5.8 8 3l3 2.8" />
    <path d="M3 10.5v2.5h10v-2.5" />
  </G>
);
export const Swap = () => (
  <G>
    <path d="M3 5.5h9.5L10 3M13 10.5H3.5L6 13" />
  </G>
);
export const Plan = () => (
  <G>
    <rect x="2.5" y="3" width="11" height="10" rx="1.5" />
    <path d="M2.5 6.5h11M6.5 6.5V13" />
  </G>
);
export const Compare = () => (
  <G>
    <circle cx="4.5" cy="4.5" r="1.6" />
    <circle cx="11.5" cy="11.5" r="1.6" />
    <path d="M4.5 6.1v3.4c0 1.1.9 2 2 2H9.9M11.5 9.9V6.5c0-1.1-.9-2-2-2H6.1" />
  </G>
);
export const Bars = () => (
  <G size={12}>
    <path d="M3 13V9M6.5 13V5.5M10 13V7.5M13.5 13V3.5" />
  </G>
);
export const Chevron = () => (
  <G size={12}>
    <path d="M4.5 6.2 8 9.7l3.5-3.5" />
  </G>
);
export const UpRight = () => (
  <G size={11}>
    <path d="M5 11 11 5M6 5h5v5" />
  </G>
);
export const Mic = () => (
  <G>
    <rect x="6" y="2.2" width="4" height="7.6" rx="2" />
    <path d="M3.8 8a4.2 4.2 0 0 0 8.4 0M8 12.2v1.8" />
  </G>
);
export const Send = () => (
  <G>
    <path d="M8 12.8V3.6M4.2 7.2 8 3.4l3.8 3.8" />
  </G>
);
export const Plus = () => (
  <G>
    <path d="M8 3.5v9M3.5 8h9" />
  </G>
);
export const Sliders = () => (
  <G size={12}>
    <path d="M3 5h10M3 11h10" />
    <circle cx="6" cy="5" r="1.4" />
    <circle cx="10" cy="11" r="1.4" />
  </G>
);
export const Lock = () => (
  <G size={13}>
    <rect x="3.5" y="7" width="9" height="6.5" rx="1.4" />
    <path d="M5.5 7V5.2a2.5 2.5 0 0 1 5 0V7" />
  </G>
);
export const Calendar = () => (
  <G size={12}>
    <rect x="2.5" y="3.5" width="11" height="10" rx="1.5" />
    <path d="M2.5 6.8h11M5.5 2.2v2.6M10.5 2.2v2.6" />
  </G>
);
export const Clock = () => (
  <G size={13}>
    <circle cx="8" cy="8" r="5.5" />
    <path d="M8 5v3.2l2 1.3" />
  </G>
);
export const Copy = () => (
  <G size={13}>
    <rect x="5.5" y="5.5" width="8" height="8" rx="1.4" />
    <path d="M10.5 5.5V3.5c0-.6-.4-1-1-1h-6c-.6 0-1 .4-1 1v6c0 .6.4 1 1 1h2" />
  </G>
);
export const Shield = () => (
  <G size={13}>
    <path d="M8 1.8 13 4v3.6c0 3-2.1 5.4-5 6.6-2.9-1.2-5-3.6-5-6.6V4z" />
  </G>
);
export const Doc = () => (
  <G size={13}>
    <path d="M4 2.5h5l3 3v8H4z" />
    <path d="M9 2.5v3h3" />
  </G>
);
