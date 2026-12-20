import { App } from "@capacitor/app";
import { Capacitor, SystemBars, SystemBarsStyle } from "@capacitor/core";
import { androidViewBack } from "../src/lib/mobile-back";

// Install once per native WebView, before React mounts the workspace.
export function installMobileUX() {
  // The first supported WebView and iOS releases predate AbortSignal.any.
  // Keep per-request Stop and session revocation effective on those devices.
  if (typeof AbortSignal.any !== "function") {
    AbortSignal.any = (signals: AbortSignal[]) => {
      const joined = new AbortController();
      for (const signal of signals) {
        if (signal.aborted) {
          joined.abort(signal.reason);
          break;
        }
        signal.addEventListener("abort", () => joined.abort(signal.reason), {
          signal: joined.signal,
          once: true,
        });
      }
      return joined.signal;
    };
  }
  const root = document.documentElement;
  const android = Capacitor.getPlatform() === "android";
  const version = Number(/Chrome\/(\d+)/.exec(navigator.userAgent)?.[1] ?? 0);

  // Older WebViews tint color-mix() with achromatic oklch hues blue.
  if (android && version > 0 && version < 120) {
    root.style.setProperty("--color-neutral-950", "#0a0a0a");
    root.style.setProperty("--color-neutral-900", "#171717");
    root.style.setProperty("--color-neutral-700", "#404040");
    root.style.setProperty("--color-neutral-400", "#a1a1a1");
    root.style.setProperty("--color-neutral-100", "#f5f5f5");
  }
  // On older Android WebViews the system owns the bars outside the page.
  if (!android || version >= 140) {
    function syncBars() {
      const style = root.classList.contains("dark")
        ? SystemBarsStyle.Dark
        : SystemBarsStyle.Light;
      void SystemBars.setStyle({ style }).catch(() => {});
    }
    new MutationObserver(syncBars).observe(root, {
      attributeFilter: ["class"],
    });
    syncBars();
  }

  if (!android) return;
  // Keep the focused field above the software keyboard even inside a sheet.
  let frame = 0;
  function revealInput() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const field = document.activeElement;
      if (!(
        field instanceof HTMLInputElement ||
        field instanceof HTMLTextAreaElement
      ))
        return;
      const { bottom, top } = field.getBoundingClientRect();
      const view = window.visualViewport;
      const available = view ? view.offsetTop + view.height : innerHeight;
      if (bottom + 16 > available || top < 0)
        field.scrollIntoView({ block: "center" });
    });
  }
  window.addEventListener("resize", revealInput);
  window.visualViewport?.addEventListener("resize", revealInput);

  void App.addListener("backButton", () => {
    const active = document.activeElement ?? document.body;
    const layer = document.querySelector(
      ':is([role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"]):not([data-closed])',
    );
    if (layer || document.querySelector('[aria-label="Stop generation"]')) {
      active.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Escape",
          code: "Escape",
          bubbles: true,
          cancelable: true,
        }),
      );
    } else if (
      window.dispatchEvent(new Event(androidViewBack, { cancelable: true }))
    ) {
      void App.minimizeApp();
    }
  });
}
