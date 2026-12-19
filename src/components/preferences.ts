import { useLayoutEffect, useState, useCallback } from "react";
import { z } from "zod/v4";

const preferencesSchema = z.object({
  theme: z.enum(["dark", "light", "system"]).catch("dark"),
  width: z.enum(["comfortable", "wide", "full"]).catch("comfortable"),
  currency: z.enum(["USD", "EUR", "JPY"]).catch("USD"),
  draftLanguage: z.enum(["en", "es", "fr", "ta"]).catch("en"),
  suggestions: z.boolean().catch(true),
  enterToSend: z.boolean().catch(true),
  voiceAutoSend: z.boolean().catch(false),
  holdToTalk: z.boolean().catch(true),
});
export type Preferences = z.infer<typeof preferencesSchema>;
export const defaults = preferencesSchema.parse({});
const key = "what-if.preferences.v1";

export function usePreferences(
  ready: boolean,
  notify: (message: string) => void,
) {
  const [preferences, set] = useState(defaults);
  const restore = useCallback(() => {
    try {
      const saved = localStorage.getItem(key);
      if (saved) set(preferencesSchema.parse(JSON.parse(saved)));
    } catch {
      notify("Couldn’t read your settings. Using defaults.");
    }
  }, [notify]);
  function change(patch: Partial<Preferences>) {
    const next = { ...preferences, ...patch };
    set(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      notify("Settings are temporary because local storage is unavailable.");
    }
  }
  const { theme, width } = preferences;
  useLayoutEffect(() => {
    if (!ready) return;
    const root = document.documentElement;
    const system = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () =>
      root.classList.toggle(
        "dark",
        theme === "system" ? system.matches : theme === "dark",
      );
    apply();
    root.dataset.chatWidth = width;
    system.addEventListener("change", apply);
    return () => system.removeEventListener("change", apply);
  }, [ready, theme, width]);
  return { preferences, restore, change };
}

// Where Daykeel opens: Today by default, or the open decision's plan. Kept
// apart from the other settings so it survives a settings reset.
const startKey = "daykeel.start-view.v1";
export function opensOnToday() {
  try {
    return localStorage.getItem(startKey) !== "plan";
  } catch {
    return true;
  }
}
export function setOpensOnToday(on: boolean) {
  try {
    localStorage.setItem(startKey, on ? "today" : "plan");
  } catch {
    // Without storage the choice lasts for this session.
  }
}
