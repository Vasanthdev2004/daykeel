"use client";

import { useEffect, useState } from "react";

// Light and dark mode. The head script in layout.tsx sets <html data-theme> before the first paint
// (the saved choice, else light); this button flips it and saves it.
type Theme = "light" | "dark";

const THEME_COLOR: Record<Theme, string> = { light: "#f7f8fb", dark: "#050f22" };

function apply(theme: Theme) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLOR[theme]);
}

export default function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>("light");

  useEffect(() => {
    const current = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
    setTheme(current);
    apply(current);
  }, []);

  const flip = () => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    setTheme(next);
    const root = document.documentElement;
    root.classList.add("theme-fade");
    apply(next);
    window.setTimeout(() => root.classList.remove("theme-fade"), 450);
    try {
      localStorage.setItem("dk-theme", next);
    } catch {
      /* private mode: the choice lasts for this visit */
    }
  };

  const dark = theme === "dark";
  return (
    <button
      className="theme-toggle"
      type="button"
      onClick={flip}
      aria-pressed={dark}
      aria-label="Dark mode"
      title={dark ? "Switch to light mode" : "Switch to dark mode"}
    >
      <svg className="theme-toggle__sun" viewBox="0 0 20 20" aria-hidden="true">
        <circle cx="10" cy="10" r="3.6" />
        <path d="M10 1.8v2.1M10 16.1v2.1M1.8 10h2.1M16.1 10h2.1M4.2 4.2l1.5 1.5M14.3 14.3l1.5 1.5M4.2 15.8l1.5-1.5M14.3 5.7l1.5-1.5" />
      </svg>
      <svg className="theme-toggle__moon" viewBox="0 0 20 20" aria-hidden="true">
        <path d="M16.4 12.6A6.8 6.8 0 0 1 7.4 3.6a6.8 6.8 0 1 0 9 9Z" />
      </svg>
    </button>
  );
}
