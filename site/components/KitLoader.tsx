"use client";

import { useEffect } from "react";

// The taste-skill kit is loaded as plain files from /assets (SKILL.md, step 0), in the order the
// starter loads it: system.js (nav, grounds, fragments, moments, pause buttons), motion.js (the hover
// layer and the hero's entrance), layout.js (the hero window's steps). They run after React has
// hydrated the page, because the kit adds and moves nodes inside the server-rendered sections.
const KIT = ["/assets/system.js", "/assets/motion/motion.js", "/assets/layout/layout.js"];

declare global {
  interface Window {
    __daykeelKit?: boolean;
  }
}

function load(src: string) {
  return new Promise<void>((resolve) => {
    const s = document.createElement("script");
    s.type = "module";
    s.src = src;
    s.onload = () => resolve();
    s.onerror = () => resolve();
    document.body.appendChild(s);
  });
}

export default function KitLoader() {
  useEffect(() => {
    if (window.__daykeelKit) return;
    window.__daykeelKit = true;
    (async () => {
      for (const src of KIT) await load(src);
    })();
  }, []);
  return null;
}
