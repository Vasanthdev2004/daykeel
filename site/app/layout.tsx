import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import KitLoader from "@/components/KitLoader";

// Head block (taste-skill system.md, Head): title and description in different words, share tags,
// the client's own favicon, theme-color = --p-bg. The canonical link waits for the client's domain.
const title = "Daykeel: cash-flow planner for freelancers";
const description =
  "Ask whether a purchase, a bill or a late invoice leaves enough cash on each day, and get charts and next steps you can click.";

export const metadata: Metadata = {
  title,
  description,
  other: {
    "site-kind": "software",
    "page-type": "software",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#f7f8fb",
};

// The kit's two head lines (starter.html): the hero's entrance guard and the moments guard. They run
// before the first paint; the kit's modules (system.js, motion.js, layout.js) are loaded by
// <KitLoader> once React has hydrated, so nothing the kit adds to the DOM can race the hydration.
// light or dark before the first paint: the saved choice, else the brand's light paper (ThemeToggle)
// the motion layer hides the hero until it runs; the timer shows it if the script never arrives
const animLine =
  "document.documentElement.classList.add('anim');setTimeout(function(){if(!window.__dkMotion)document.documentElement.classList.add('anim-done')},4000)";
const themeLine =
  "try{var t=localStorage.getItem('dk-theme');if(t!=='dark')t='light';var r=document.documentElement;r.dataset.theme=t;r.style.colorScheme=t}catch(e){}";

// :root block exactly as start.mjs brand printed it (PLAN.md)
const rootBlock = `:root {
  --p-bg: #f7f8fb; --p-surface: #eef1f7; --p-ink: #081b39; --p-muted: #46505f;
  --p-accent: #194be7; --p-accent-ink: #f5f7fc; --p-action: #194be7; --p-action-ink: #f5f7fc;
  --p-inv-bg: #081b39; --p-inv-surface: #162844; --p-inv-ink: #f5f7fc; --p-inv-muted: #989b9e;
  --p-inv-accent: #f5f7fc; --p-inv-accent-ink: #081b39; --p-inv-action: #f5f7fc; --p-inv-action-ink: #081b39;
  --font-display: "Instrument Sans", system-ui, sans-serif;
  --font-text: "Instrument Sans", system-ui, sans-serif;
  --font-mono: "DM Mono", ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
  --display-weight: 500;
  --display-tracking: -0.028em;
  --display-tracking-xl: -0.036em;
  --display-stretch: 96%;
  --ly-scale: 1.04;
}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      data-type="software"
      data-radius="sharp"
      data-ground="sky"
      data-buttons="pill"
      data-motion=""
      suppressHydrationWarning
    >
      <head>
        <meta property="og:type" content="website" />
        <meta property="og:title" content={title} />
        <meta
          property="og:description"
          content="A cash-flow planner that answers money questions with live charts, clickable days and next steps that wait for your approval."
        />
        <meta property="og:image" content="share.jpg" />
        <meta name="twitter:card" content="summary_large_image" />
        <link rel="icon" href="/brand/favicon.svg" type="image/svg+xml" />
        {/* <link rel="canonical" href="https://[the client's domain]/"> : no domain yet (README) */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,500..900&family=Instrument+Sans:wdth,wght@75..100,400..700&family=DM+Mono:wght@400;500&display=swap"
          rel="stylesheet"
        />
        <link rel="stylesheet" href="/assets/system.css" />
        <link rel="stylesheet" href="/assets/ui/cards.css" />
        <link rel="stylesheet" href="/assets/motion/motion.css" />
        <link rel="stylesheet" href="/assets/backgrounds/backgrounds.css" />
        <link rel="stylesheet" href="/assets/layout/layout.css" />
        <link rel="stylesheet" href="/assets/icons/icon.css" />
        <style dangerouslySetInnerHTML={{ __html: rootBlock }} />
        <link rel="stylesheet" href="/assets/ui/base.css" />
        <link rel="stylesheet" href="/assets/ui/toggles/fragment.css" />
        <link rel="stylesheet" href="/assets/ui/checklist/fragment.css" />
        <link rel="stylesheet" href="/assets/ui/code/fragment.css" />
        <link rel="stylesheet" href="/site.css" />
        <link rel="stylesheet" href="/v3.css" />
      </head>
      <body suppressHydrationWarning>
        {/* first thing in the body, not in the head: a browser extension that injects its own script
            into the head can then never be paired with this one during hydration */}
        <script suppressHydrationWarning dangerouslySetInnerHTML={{ __html: `${themeLine};${animLine}` }} />
        {children}
        <KitLoader />
      </body>
    </html>
  );
}
