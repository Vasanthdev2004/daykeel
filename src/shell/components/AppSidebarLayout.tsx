/* Adapted from apps/web/src/components/AppSidebarLayout.tsx @ 0cf50e1. MIT, see LICENSE.shell. */
"use client";
import {
  useState,
  useEffect,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";
import { cn } from "../lib/utils";
import { useMediaQuery } from "../hooks/useMediaQuery";
import {
  Sidebar,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  useMobileSidebarSheetMounted,
  useSidebar,
  useSidebarVisibility,
} from "./ui/sidebar";
import {
  clampThreadSidebarWidth,
  resolveInitialThreadSidebarWidth,
  resolveThreadSidebarMaximumWidth,
  resolveThreadSidebarMinimumWidth,
  THREAD_MAIN_CONTENT_MIN_WIDTH,
  THREAD_SIDEBAR_WIDTH_STORAGE_KEY,
} from "./threadSidebarWidth";

function subscribeToViewportWidth(onChange: () => void): () => void {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}
function readViewportWidth(): number {
  return window.innerWidth;
}

function readInitialThreadSidebarWidth() {
  try {
    const width = Number(
      localStorage.getItem(THREAD_SIDEBAR_WIDTH_STORAGE_KEY),
    );
    return resolveInitialThreadSidebarWidth(
      width > 0 && Number.isFinite(width) ? width : null,
    );
  } catch {
    return resolveInitialThreadSidebarWidth(null);
  }
}

function SidebarControl() {
  const mobileSidebarSheetMounted = useMobileSidebarSheetMounted();
  const isSidebarVisible = useSidebarVisibility();
  const { toggleSidebar } = useSidebar();
  useEffect(() => {
    function toggle(event: KeyboardEvent) {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "b" &&
        !document.querySelector(
          '[data-slot="dialog-popup"],[role="alertdialog"]',
        )
      ) {
        event.preventDefault();
        toggleSidebar();
      }
    }
    window.addEventListener("keydown", toggle);
    return () => window.removeEventListener("keydown", toggle);
  }, [toggleSidebar]);
  return (
    <div
      className={cn(
        "pointer-events-none fixed left-[var(--workspace-controls-left)] top-[var(--workspace-controls-top)] z-50 flex h-[var(--workspace-topbar-height)] items-center max-md:hidden",
        mobileSidebarSheetMounted && "hidden",
      )}
      data-sidebar-control=""
    >
      <SidebarTrigger
        className="pointer-events-auto"
        title="Toggle sidebar (Ctrl+B)"
        aria-label={isSidebarVisible ? "Hide sidebar" : "Show sidebar"}
      />
    </div>
  );
}
export function AppSidebarLayout({
  children,
  sidebar,
}: {
  children: ReactNode;
  sidebar: ReactNode;
}) {
  const [sidebarWidth, setSidebarWidth] = useState(
    readInitialThreadSidebarWidth,
  );
  const viewportWidth = useSyncExternalStore(
    subscribeToViewportWidth,
    readViewportWidth,
    () => 1280,
  );
  const sidebarMinimumWidth = resolveThreadSidebarMinimumWidth(196, 16);
  const sidebarMaximumWidth = Math.min(
    420,
    resolveThreadSidebarMaximumWidth(viewportWidth, sidebarMinimumWidth),
  );
  const panelAnimationDurationMs = 180;
  const routePanelAnimationsActive = !useMediaQuery(
    "(prefers-reduced-motion: reduce)",
  );
  const resetSidebarWidth = () => {
    try {
      localStorage.removeItem(THREAD_SIDEBAR_WIDTH_STORAGE_KEY);
    } catch (error) {
      console.error("Could not clear persisted thread sidebar width.", error);
    }
    setSidebarWidth(resolveInitialThreadSidebarWidth(null));
  };
  const sidebarProviderStyle = {
    "--sidebar-width": `${clampThreadSidebarWidth(sidebarWidth, sidebarMinimumWidth, sidebarMaximumWidth)}px`,
    "--panel-animation-duration": `${panelAnimationDurationMs}ms`,
  } as CSSProperties;

  return (
    <SidebarProvider
      className="h-dvh! min-h-0!"
      data-panel-animations={routePanelAnimationsActive ? "true" : "false"}
      storageKey="what-if.sidebar.open"
      style={sidebarProviderStyle}
    >
      <Sidebar
        side="left"
        collapsible="offcanvas"
        data-app-sidebar=""
        role="navigation"
        aria-label="Decisions"
        resizable={{
          collapseOnResize: true,
          maxWidth: sidebarMaximumWidth,
          minWidth: sidebarMinimumWidth,
          shouldAcceptWidth: ({ currentWidth, nextWidth, wrapper }) =>
            nextWidth <= currentWidth ||
            wrapper.clientWidth - nextWidth >= THREAD_MAIN_CONTENT_MIN_WIDTH,
          storageKey: THREAD_SIDEBAR_WIDTH_STORAGE_KEY,
          onResize: setSidebarWidth,
        }}
      >
        {sidebar}
        <SidebarRail onDoubleClick={resetSidebarWidth} />
      </Sidebar>
      {children}
      <SidebarControl />
    </SidebarProvider>
  );
}
