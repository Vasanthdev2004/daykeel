# [Daykeel landing page](https://daykeel.vercel.app/)

The landing page for Daykeel, the local cash-flow planner in the parent folder. It is a separate
Next.js app (Next 16.5.3, React 19.3.1) built as a static export, so `npm run build` writes a plain
site to `out/` that any static host can serve. The standalone `/try/` page bundles the app's
interactive Studio sample with the app's OpenUI runtime, styles and local calculations.

The page was built with the taste-skill kit (tasteskill 2.5.1, MIT, licence in `public/assets/LICENSE`).
Only the kit files this page loads are kept in `public/assets/`: `system.css`, `system.js`, the `ui/` and
`motion/` folders, `layout/layout.css`, `layout/layout.js`, `backgrounds/backgrounds.css` and the icons in
use. They are unchanged copies, loaded as plain CSS and module scripts; `components/KitLoader.tsx` loads
`system.js`, `motion/motion.js` and `layout/layout.js` after React has hydrated. The page's own layout and
motion live in `public/v3.css` and `components/Motion.tsx`.

## Run it

Use Node 24 or newer. Install both sets of dependencies from the repository root.

```sh
npm ci
npm --prefix site ci
npm --prefix site run dev      # http://127.0.0.1:3110
npm --prefix site run build    # static export in site/out/
```

Serve the exported folder at the root of a static host with directory indexes enabled.
For example, run `npx serve site/out` and open `/try/`. The local Daykeel server stays private.

### Try the late invoice

Both commands above build the demo once at startup. To refresh just the demo during development,
run `npm --prefix site run build:try` and reload `/try/`. This writes two copies of the same document.

- `site/public/try/index.html` is copied into the static export when you run the site build.
- `build/daykeel-try.html` opens directly from disk. It embeds its scripts, styles, fonts, logos and
  license notices, and leaves out the home link when opened as a local file.

The sample uses fictional March 2027 figures and preset OpenUI layouts. It needs no account or API key.
It has no access to the app's ledger or providers. Its content security policy blocks network requests.
The hosted sample shares the site's theme preference. Its feedback form lets visitors save or copy
their own answers without submitting them.

## What is on the page

| Section | Picture |
| --- | --- |
| Hero | The category set across the screen; the Ask Daykeel window (Studio sample) lies back and stands up as the page scrolls, with the same answer on a phone and three clay day characters |
| The line | "Answers are things to click." in two rows of giant type that slide against each other with the scroll |
| What Daykeel is | One paragraph that lights up word by word while the screen holds, then four figures that count up (NumberFlow) |
| How it works | A held screen with three steps: the Import CSV preview (the app's five sample transactions), the composer, and a working Ask Daykeel answer |
| Plans | Five dark cards: the shortfall fix on the balance chart, the client message draft, renewals, reviews, voice input |
| OpenUI | The example OpenUI Lang program from src/lib/dashboard-catalog.ts, the allowlist checks, the metric rows, on one line that draws itself |
| Downloads | Direct links for Windows, both Mac chips, Android, iOS Simulator and two offline browser options, followed by phone pairing |
| Privacy | What is sent to the provider, beside the app's Sharing permissions |
| Models | The CLI sign-ins and API-key providers with their real marks, and which of them transcribe voice |
| Questions | Setup, the decision scorecard, the optional encrypted vault, offline use and currencies |
| Close | The paper boat and links to the download section and demo |

## Publishing the site and apps

The [downloads section](https://daykeel.vercel.app/#downloads) uses versioned URLs on the
production site so the static export also works for visitors without GitHub access.
[release.json](release.json) lists the seven public files, their sizes and SHA-256 digests.
The iOS ZIP is for Simulator on a Mac. Keep device archives and signing keys private.

1. Build the site from the repository root with `npm --prefix site run build`.
2. Run `npm --prefix site run package:downloads`. It verifies each binary in
   `build/releases/v0.1.1/` (using the version in the manifest) and writes the verified downloads and
   `SHA256SUMS.txt` to the export. To use another local release folder, append
   `-- /absolute/path/to/assets`. Stop if any file fails verification.
3. Run `npm --prefix site run package:films`. The command verifies the two narrated MP4s
   against their SHA-256 digests and copies them from `build/Daykeel-Submission/` into
   `site/out/films/`. On a new machine, download the [one-yen demo](https://daykeel.vercel.app/films/daykeel-one-yen.mp4)
   as `Daykeel-One-Yen.mp4` and the [uncut model run](https://daykeel.vercel.app/films/daykeel-live-openui.mp4)
   as `Daykeel-Live-OpenUI.mp4` into that folder first. Retain previous versioned app downloads
   in the export so existing links keep working.
4. In a clean staging directory linked to the Vercel project `zero-oss-program/daykeel`,
   copy the contents of `site/out/` to `.vercel/output/static/` and
   [vercel-output.json](vercel-output.json) to `.vercel/output/config.json`.
   Keep the local app server, repository and environment files outside that output.
5. Check the linked project with `vercel project inspect --scope zero-oss-program`.
   From that directory run `vercel deploy --prebuilt --prod --scope zero-oss-program`.
   Check the home page, `/try/`, the downloads and their checksums without signing in.

For each new release, update the version, filenames, byte counts and digests together.
Refresh `public/share.jpg` with a 1200 × 630 capture when the hero changes.

## Credits

| Part | Source | Version | Licence |
| --- | --- | --- | --- |
| NumberFlow (`@number-flow/react`), the rolling figures in the Answers card | https://github.com/barvian/number-flow | 0.6.2 (npm) | MIT, Copyright (c) 2024 Maxwell Barvian |
| Prompt Kit `PromptSuggestion`, ported to plain CSS in `components/prompt-kit/PromptSuggestion.tsx` | https://github.com/ibelick/prompt-kit/tree/5a9496635cc0e1bf7679fe2a9e35d9b36b99c08a/components/prompt-kit | commit 5a94966 | MIT, Copyright (c) 2025 Julien Thibeaut (`components/prompt-kit/LICENSE.md`) |
| Archivo | [Google Fonts](https://github.com/google/fonts/tree/main/ofl/archivo) | v25, variable, wdth 62–125, wght 500–900 | [SIL Open Font License 1.1](public/fonts/archivo-OFL.txt) |
| Instrument Sans | [Google Fonts](https://github.com/google/fonts/tree/main/ofl/instrumentsans) | v4, variable, wdth 75–100, wght 400–700 | [SIL Open Font License 1.1](public/fonts/instrument-sans-OFL.txt) |
| DM Mono | [Google Fonts](https://github.com/google/fonts/tree/main/ofl/dmmono) | v16, 400 and 500 | [SIL Open Font License 1.1](public/fonts/dm-mono-OFL.txt) |
| Provider marks (OpenAI, Anthropic, Claude Code, OpenCode, Google Gemini, OpenRouter, Groq, Mistral, DeepSeek, xAI) | gilbarbara/logos via the kit's `icons.mjs` | commit d6960edc1b73 | CC0 1.0 for the files; the marks are trademarks of their owners (`public/assets/icons/icons-credits.json`) |
| Layout, cards, fragments, motion, moments, grounds and effects | taste-skill kit | 2.5.1 | the kit's own terms |
| Daykeel logo and favicon (`public/brand/`) | the client's `brand/` folder | | the client's own |
| GSAP with ScrollTrigger, every scroll animation (`components/Motion.tsx`) | https://gsap.com | 3.15.1 (npm) | GSAP Standard License, free of charge: https://gsap.com/community/standard-license/ |
| Lenis, smooth scrolling | https://github.com/darkroomengineering/lenis | see package.json (npm) | MIT, Copyright (c) darkroom.engineering |
| Clay day characters, the paper boat and the five privacy icons in `public/art/` | Generated for this page with GPT Image; no third-party artwork | n/a | Project asset |

The landing page serves unmodified WOFF2 files from [public/fonts](public/fonts). The versions above refer to the [Google Fonts web files](https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,500..900&family=Instrument+Sans:wdth,wght@75..100,400..700&family=DM+Mono:wght@400;500&display=swap). The static export includes the copyright notices and licenses for all three families.

GSAP, Lenis, NumberFlow and Prompt Kit are all listed on https://designeer.xyz/resources. The page layout takes its direction (giant condensed type, floating characters, dark feature cards) from current product landing pages; no code, copy or artwork is taken from any of them.

Photographs: none. The page shows only the product's own interface.

## Illustrations on the landing page

- The app windows on the page are HTML and SVG rebuilt from the app's screenshots, not screenshots
  or the running app. Their figures are the app's fictional Studio sample.
- The Answers card runs a fixed script in the browser: it computes nothing and calls no model. Its
  **Open as a plan** and **Explain results** chips are drawn as in the app and do nothing here; each
  says what it does in the app in its tooltip.
- The Reviews schedule (Cash flow weekly, Bills and subscriptions daily, Transaction check monthly)
  is one example setting; the app lets you choose each.
- The voice pill shows a held recording at 0:02 with drawn level bars.

## Narrow screens

- On a phone (under 640px) the Plans section drops the **Runs reviews on a schedule** card and the grey
  second half of its heading, so the section keeps to two screens; the Models section puts the CLI
  sign-ins on its first screen and the API-key providers on its second.
- On a tablet (640-1023px) the Answers and Privacy splits stay side by side on one screen each, and the
  hero window drops its sidebar and the balance chart.
- On a short desktop screen (1024-1279px wide, 900px tall or less) the Layouts section takes two
  screens; on any desktop screen 820px tall or less the hero window shows only the chart cards' heads.

## Checks

The finish gate (`gate.mjs out/index.html --root out`) passes with two waivers, recorded with their
reasons in `.taste-skill/waivers.json`: the Ask Daykeel answer's own chips and Approve button count as
extra button looks, and at one 390px scroll stop a provider row sits under the fixed action bar.

`perf.mjs` reports one broken request, `/%23n`. It comes from the kit's `effects/fx.js`
(`grainCSS()` leaves the `#` of `url(#n)` unescaped in its data URL), which only runs when WebGL is
off. The kit's files are not edited here.
