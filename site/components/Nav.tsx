"use client";

// The floating navigation: one glass bar that hides while the page scrolls down and returns on
// the way up (Motion.tsx toggles .is-hidden), with a full-width menu on small screens.
import { useEffect, useState } from "react";
import ThemeToggle from "./ThemeToggle";

const LINKS: [string, string][] = [
  ["How it works", "#how"],
  ["Plans", "#plans"],
  ["OpenUI", "#openui"],
  ["Apps", "#apps"],
  ["Privacy", "#privacy"],
  ["Questions", "#faq"],
];

export default function Nav({ repo }: { repo: string }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className={open ? "v-nav is-top is-open" : "v-nav is-top"}>
      <a className="v-skip" href="#main">
        Skip to content
      </a>
      <a className="v-nav__logo" href="#top" aria-label="Daykeel, back to the top">
        <img className="dk-logo" src="/brand/lockup-primary.svg" alt="" width="112" height="26" />
      </a>
      <nav className="v-nav__links" aria-label="Main">
        {LINKS.map(([label, href]) => (
          <a href={href} key={href}>
            {label}
          </a>
        ))}
      </nav>
      <div className="v-nav__end">
        <ThemeToggle />
        <a className="v-btn v-btn--sm" href={repo} aria-label="Get Daykeel on GitHub">
          <i className="v-gh" aria-hidden="true" />
          <span>
            <span className="v-nav__long">Get Daykeel on </span>GitHub
          </span>
        </a>
        <button
          className="v-nav__menu"
          type="button"
          aria-expanded={open}
          aria-controls="v-menu"
          aria-label="Menu"
          onClick={() => setOpen((v) => !v)}
        >
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <path d={open ? "M4 4l10 10M14 4L4 14" : "M2 6h14M2 12h14"} stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <div id="v-menu" className="v-menu" hidden={!open}>
        {LINKS.map(([label, href]) => (
          <a href={href} key={href} onClick={() => setOpen(false)}>
            {label}
          </a>
        ))}
      </div>
    </header>
  );
}
