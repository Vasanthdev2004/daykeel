import "@fontsource-variable/inter";
import "@/shell/index.css";
import "@/app/globals.css";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ChevronLeft, Moon, Sun } from "lucide-react";
import { Button } from "@/shell/components/ui/button";
import TryDaykeel from "@/components/try-daykeel";

const offline = location.protocol === "file:";
const darkLogo = new URL(
  "../../site/public/brand/lockup-white.svg",
  import.meta.url,
).href;
const lightLogo = new URL(
  "../../site/public/brand/lockup-primary.svg",
  import.meta.url,
).href;

// Share only the landing page's theme. The app and its store never boot here.
function applyTheme(dark: boolean) {
  document.documentElement.classList.toggle("dark", dark);
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
}

try {
  applyTheme(
    offline
      ? matchMedia("(prefers-color-scheme: dark)").matches
      : localStorage.getItem("dk-theme") === "dark",
  );
} catch {
  // The page also runs when storage is blocked.
}

function Header() {
  const [dark, setDark] = useState(
    document.documentElement.classList.contains("dark"),
  );
  function toggleTheme() {
    applyTheme(!dark);
    setDark(!dark);
    if (offline) return;
    try {
      localStorage.setItem("dk-theme", dark ? "light" : "dark");
    } catch {
      // The theme will last until the next visit.
    }
  }

  const logo = (
    <img
      src={dark ? darkLogo : lightLogo}
      width="94"
      height="22"
      alt="Daykeel"
    />
  );
  return (
    <header className="flex items-center justify-between border-b px-3 py-1 sm:px-6">
      {offline ? (
        logo
      ) : (
        <a
          href="/"
          aria-label="Back to Daykeel"
          className="flex min-h-11 items-center gap-2 rounded-md text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          <ChevronLeft className="size-4" aria-hidden />
          {logo}
        </a>
      )}
      <Button
        size="icon-xl"
        variant="ghost"
        aria-label="Dark mode"
        aria-pressed={dark}
        onClick={toggleTheme}
      >
        {dark ? <Sun aria-hidden /> : <Moon aria-hidden />}
      </Button>
    </header>
  );
}

createRoot(document.getElementById("root")!).render(
  <>
    <Header />
    <TryDaykeel />
  </>,
);
