"use client";

import { useEffect } from "react";

// Changing a compiled chunk should also replace the installed offline shell,
// even when the service worker implementation itself hasn't changed.
async function install() {
  const response = await fetch("/offline/assets.json", {
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
  });
  if (!response.ok) return;
  const hash = await crypto.subtle.digest(
    "SHA-256",
    await response.arrayBuffer(),
  );
  const build = Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  await navigator.serviceWorker.register("/sw.js?build=" + build, {
    scope: "/",
    updateViaCache: "none",
  });
}

export function InstallWorker() {
  useEffect(() => {
    if (
      !window.isSecureContext ||
      !("serviceWorker" in navigator) ||
      !["127.0.0.1", "localhost", "[::1]"].includes(location.hostname) ||
      /Electron\//i.test(navigator.userAgent) ||
      "Capacitor" in window
    )
      return;
    void install().catch(() => {
      // Browser storage may be disabled. The online workspace still works.
    });
  }, []);
  return null;
}
