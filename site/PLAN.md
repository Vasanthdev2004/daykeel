> Superseded on 2026-12-19. This is the plan of the first layout. The page was rebuilt since (full-bleed sections, GSAP scroll scenes, light and dark themes); README.md describes what is built now.

Notes: kind software (page type software, site-kind software; <html data-type="software">, meta page-type software, meta site-kind software)
Notes: deal hero centred · palette = the client's own colours through start.mjs brand (bg paper #FFF5DF, ink #081B39, accent cobalt #194BE7) · type instrument (Instrument Sans + DM Mono) · radius sharp (fintech) · nav nav-cards · footer footer-columns · close close-type · rhythm surface-pairs · buttons arrow · mark stack (not used: the client's own Daykeel lockup SVG replaces it) · lit ground sky · effect grain-gradient (hero frame) · card grounds none (effects.mjs pick: "no effects match these filters" for family grain, so the slot is dropped; panels take the lit ground plain) · CSS grounds: layouts bg-mist, models bg-band, the rest plain · moments iris-opens (#privacy) and liquid-type (#statement) · scene none · hero moment none (two section moments fill the page's two). Why the palette fits: these are Daykeel's own campaign colours (the paper ground, navy wordmark and cobalt sea of its brand art), so the one cobalt primary reads as the logo's blue while the app's black-and-white interface sits inside the window as it really looks.

```text
Primary action: Get Daykeel on GitHub -> https://github.com/Vasanthdev2004/daykeel (nav, hero, close, phone bar; nowhere else)
Gate: armed from site/ with --start out/index.html --root out --kind software --category "Local cash-flow decision workspace" --primary "Get Daykeel on GitHub"
```

```text
VOICE CARD (copy-voice.md section 2; never on the page)
Voice: technical-dry, with proof (copy-registers.md 2); one move borrowed from 11, the product as the subject of feature lines
Pairs: exact, not cold; sure, not loud; plain in the FAQ and the privacy rows
Person: "you" for what the buyer gets; "Daykeel" (never "the platform", "the tool") as the subject of feature lines; no "we"
Sentences: mostly 8 to 16 words; one long one a section where it explains a mechanism
Humour: none (money)
House words: plan, ledger, reserve, lowest balance, next step, Approve change, Ask Daykeel, provider, this device; the same word every time
Real UI strings on the page as written in the app: Approve change, Reject, Keep current plan, Try in a copy, Open as a plan, Explain results, Update results, Hold Space to talk
Admission: no bank connection; voice input is not on phones yet; Daykeel cannot pay, cancel or send anything
Enemy: a category, never the reader: the chatbot that answers a money question with paragraphs
Never: virtue words about ourselves, a pun on keel or sailing, invented customers, quotes or figures, a strip of claims
```

```text
FACT SHEET (from D:/Projects/Hackathons/What if/README.md, brand/README.md and src/; nothing else)
What it is: a cash-flow planner that checks whether a purchase, bill or delayed payment leaves enough cash on each date, and answers questions with live charts, clickable rows and next steps (README intro; brand README line 1).
Category words: cash-flow planner / local cash-flow decision workspace.
For whom: freelancers and small studios paid by client invoices (the Studio sample, the freelancer cases, client caps, advances, client-message drafts); a household too (Household sample); Personal holds your own entries.
Not for: anyone who wants bank sync ("There is no bank connection, money movement or automated fee calculation"); voice on a phone ("Phones don't support it yet").
What they do today instead: a chatbot that answers in paragraphs (the buildathon's enemy; README: "Answers are things to click, not paragraphs to read").
True difference, with proof:
 - The model writes one short caption and picks up to three local finance checks; Daykeel then shows live charts, linked rows and next steps.
 - Next steps change nothing until you choose Approve change; a stress test only previews (Keep current plan / Try in a copy).
 - Calculations, charts, row links and next steps run on this device; the provider receives the message, date, workspace type and up to six recent questions and replies.
 - Every decision view renders through the official OpenUI packages (@openuidev/react-lang and lang-core 1.3.1); the program carries no amounts, labels or data; the validator allows 32 statements and 1,800 characters at most; queries, mutations, $state, actions, built-in functions and expressions fail.
 - Update results reruns local checks without a model call. Reviews run daily, weekly or monthly with no provider requests.
Numbers (all from the README or the app's Studio sample, fictional March 2027 data):
 - Studio sample: opening balance $2,500; client invoice €3,000 ($3,300) Mar 5; camera ¥180,000 ($1,200) Mar 8; rent $1,600 Mar 12; reserve $800; closing $3,000; EUR 1 = USD 1.10, USD 1 = JPY 150.
 - Invoice dragged to Mar 19: rent leaves $300 short on Mar 12; protecting the reserve takes $1,100; "Use €1,000 minimum" brings the balance to $800; draft: €1,000 by March 11 and €2,000 on March 19; nothing is sent.
 - Late payment + "Buy on Mar 20 instead": projected low $900 on Mar 12, closing $3,000.
 - Spending by category: Rent $1,600 (57.1%), Purchases $1,200 (42.9%), total $2,800. Balance peaks at $5,800.
 - Up to 24 completed turns saved per account and decision; up to 6 recent turns sent; importer up to 500 transactions per account; up to 8 accounts; 20 versions per decision.
 - Run: Node 24 or newer and npm; npm ci, npm run dev, open http://127.0.0.1:3000.
Providers: ChatGPT · Codex (default gpt-6.3-astra), Claude Code, OpenCode (installed CLIs); API keys for OpenAI, Anthropic, Google Gemini, OpenRouter, Groq, Mistral, DeepSeek and xAI; keys encrypted in ~/.what-if/providers.
Voice: microphone button or hold Space to talk; the selected provider transcribes; recordings never saved; works in the browser and the Windows desktop app.
Platforms: browser and installed web app, Windows x64 portable EXE, macOS DMG, Android debug APK, iOS simulator build (all built from the repo; no public release).
People: none named for the page (the user's name stays off the page).
Limits: no bank connection; cannot initiate a payment, cancel a service or send a message; voice not on phones; results are snapshots.
Offer: free source on GitHub (repo public for judges); no price, no trial, no account.
Main action: Get Daykeel on GitHub. Hard fact for the first screen: "Built with OpenUI 1.3.1" (the pill) and the window's figures ($3,000 closing, $800 reserve, Mar 12).
Real material: brand/logos/lockup-primary.svg (nav), lockup-paper.svg (dark use), icons/favicon.svg, social/presentation-cover.png and art/crossing.png (brand art, not placed: see Photographs); the app's own screens (scratchpad screenshots 01-08, push-to-talk 1-5) rebuilt as live HTML; the README's OpenUI Lang example program; provider marks from icons.mjs (all eleven resolve: openai, claude-code, logos:opencode-icon, anthropic, gemini, openrouter, groq, mistral, deepseek, logos:x-ai).
Not available: customer logos, quotes, reviews, usage figures, team photographs, a domain. None are invented.
```

```text
SECTIONS (one line each; screens at 1440x900; ids are the anchors)
1  hero       What it is and who it is for; the app answering.      picture: the app-frame (Ask Daykeel window with sidebar list and the open answer: donut + balance chart + next steps), kind object (1 of 3)   screens 1   effect: grain-gradient lit frame (sky), drawn once and held; the hero's own loop: question stays, tool line, answer and actions arrive 0.9 s apart, hold 2.4 s (pause disc); entrance data-enter
2  answers    Next steps wait for approval.                           picture: live Ask Daykeel answer (.ui, interactive): next-step chips (Prompt Kit PromptSuggestion) -> proposal card with Projected low rolling -$300 -> $900 (NumberFlow), Reject / Approve change; kind use   screens 1 (2 at 768/820: tablet rule)   motion: click swap only
3  statement  The client's own line.                                  picture: none (dealt statement moment's own section)   screens 1   moment: liquid-type on the h2 ("Answers are things to click."; 5 words, 2-6 allowed) - the page's one pointer effect; rests on touch and reduced motion
4  plans      Plans move with your bills.                             picture: bento, kind parts: wide = balance chart with the red "Mar 12 · -$300" label and the advance slider (the group's one loop); small = draft message card, renewals toggles, reviews schedule, voice pill   screens 2 (.g2: row 1 h2 + span-8/span-4; row 2 three span-4)
5  layouts    How OpenUI draws a layout, in 3 steps.                  picture: steps, three cards, kind diagram/parts: code (the real OpenUI Lang program), checklist (allowlist rules), stat (closing $3,000, lowest $2,500, reserve $800); ground bg-mist   screens 1
6  privacy    What the provider sees; the rest stays here.            picture: split, type-led rows + toggles fragment "Sharing permissions"; kind parts; .ground-surface (the surface-pairs band)   screens 1   moment: iris-opens (the section on its new ground opens from an inset panel in the old ground; finished before the top is a fifth down)
7  models     Runs on your own model account.                         picture: integrations-grid (11 providers, the big grid, two labelled groups), real colour icons; ground bg-band   screens 1
8  questions  FAQ, the plain zone.                                    picture: none (FAQ, allowed once; neighbours 7 and 9 have pictures)   screens 1
9  closing    footer.closing: close-type + footer-columns             picture: the big button   screens 1
Beats: effect (1), liquid-type (3), iris-opens (6): never neighbours, calm sections between, back third (7-9) calm. Object lines: 1 only (the app-frame); the rest use, parts, diagram, type.
Layout repeats: split (answers, privacy), bento, steps (three cards), grid frame: no card layout more than twice; neighbours differ.
Calm after two visuals: answers V, statement C, plans V, layouts V, privacy C (type-led rows), models V, questions C.
Tablet: answers and privacy splits stack to two screens at 768/820 (@media 640-1023 { #answers, #privacy { --h: 2 } }) unless the stacked content fits 832px.
Phone: the hero window shows the open answer only (list hidden); the answers frame keeps the card and its chips; bento and steps one column (--hm: 2 where needed).
Words: about 700 page words over 10 screens (60-80 a screen).
```

```text
MOTION, WHY EACH MOVES
- hero entrance (data-enter): the category and buyer arrive first, then what to do.
- hero loop (window, data-ui-loop / [data-m-loop], 3.2-4 s, pause disc): shows that an answer arrives as charts and buttons, not paragraphs.
- grain-gradient in the hero frame: the one effect, a lit ground the window stands on; still under reduced motion.
- answers click swap (NumberFlow, 500 ms, cubic-bezier(.22,1,.36,1)): the low point changes only because the visitor chose the next step.
- plans wide card loop (slider -> the March 12 label): an advance fixes the shortfall; the four small cards hold still and play under the pointer.
- liquid-type (#statement): the client's own sentence answers the pointer; the page's one pointer effect (no fx-button, no fx-spotlight, no hero cursor-spotlight).
- iris-opens (#privacy): the one section on a new ground opens onto it as the visitor arrives.
- hover layer everywhere: every link, button and linked card answers the pointer.
```

## Draft: head

Daykeel: cash-flow planner for freelancers

Ask whether a purchase, a bill or a late invoice leaves enough cash on each day, and get charts and next steps you can click.

## Nav

Product · Layouts · Privacy · Models · Questions

Get Daykeel on GitHub

#### Ask Daykeel

Answers with charts, rows and next steps

#### Plans

Drag a payment and see the lowest day

#### Compose dashboard

Describe a layout in one sentence

## Hero

Built with OpenUI 1.3.1

# Cash-flow planner for freelancers

Ask if a purchase or a late invoice leaves enough cash. Daykeel answers with charts you can click.

Get Daykeel on GitHub

See an answer

```text
HERO WINDOW (role="img"; aria-label: "Ask Daykeel in the Studio sample: a spending donut, a balance chart and next steps under the question"; the app's own UI, black and white, rebuilt in HTML/SVG)
Sidebar: Daykeel lockup (white) · Ask Daykeel (active) · New decision · Search decisions · Switch to Personal · Import CSV · Workspace: Studio · Camera purchase · Late payment  Short Mar 12 · Spending limit  Short Mar 12 · Sample data · Live layouts
Header: Studio / Camera purchase · Plan · Compare
Thread: user bubble "Where is my money going, and when do I run lowest?"
Tool line: Spending analyst · Local snapshot · v0
Caption: "Start with your biggest spending categories, then check when your projected balance reaches its lowest point."
Label: Live charts · full plan
Chart 1 "Spending by category" (Donut): $2,800 Total · Rent 57.1% $1,600 · Purchases 42.9% $1,200
Chart 2 "Balance over time" (Area): $3,000 Mar 31 · $5,800 · $0 · Mar 1 · Mar 31 · End of day · Reserve $800 (dashed)
Next steps: Open as a plan · Explain results
Composer (in the fade; Prompt Kit PromptInput shape, static): "Ask about your finances or describe a change…" · Assumptions · Camera purchase · GPT-6.3-Astra · mic · send; foot: Mar 2027 · USD · Sends question + recent turns
Loop: the question stays; the tool line, the caption with both charts, then the next-step row arrive about 0.9 s apart; hold 2.4 s; replay. Rest frame = the whole answer.
```

## Draft: answers

### Next steps that wait for your approval

Daykeel runs up to three local checks for each question. A row with a day opens that day's calculation, and a next step changes nothing until you choose Approve change.

Stress tests preview a late payment and keep your plan.

A proposal expires when the plan changes or you reload.

Update results reruns the checks with no model call.

Read how Ask Daykeel works

```text
ANSWERS FRAME (live .ui region, role="group", aria-label "Ask Daykeel answer in the Late payment plan"; frame--split span-6 start-7, 5:4, stage--fade-br)
Header: Studio sample · Ask Daykeel · Reviews
Current plan row: Projected close $3,000 · Lowest balance -$300 (Mar 12) · Reserve $800
Caption: "The balance first falls below reserve on 2027-03-12. The largest gap is $1,100."
Next-step chips (Prompt Kit PromptSuggestion, real <button>s): Buy on Mar 20 instead · Open as a plan · Explain results
Click "Buy on Mar 20 instead" -> a request bubble "Buy on Mar 20 instead" and the proposal card:
  Simulation · Test purchase budget
  ¥180,000 on 2027-03-20 · replaces the ¥180,000 purchase in this plan.
  Studio · USD · Changes this plan only.
  Projected low $900 · Mar 12 (NumberFlow rolls from -$300; colour ink -> green)   Closing balance $3,000
  [Reject] [Approve change]
Reject -> the card closes, the low reads -$300 again. Approve change -> the card closes and the current plan row's Lowest balance rolls to $900 (NumberFlow); the chip becomes Undo.
"Open as a plan" and "Explain results" chips: drawn as in the app, aria-disabled with a title naming what they do in the app (no dead link, no page note).
Server-rendered state = the finished, readable state; without script the card shows open with $900.
```

## Draft: statement

### Answers are things to click.

The model writes one short caption and picks the checks. Daykeel draws the charts, rows and buttons from your ledger, on your device.

## Draft: plans

### Plans that move with your bills. Drag a date, split an invoice or pin the result.

#### Fixes a shortfall on the chart

Drag the invoice to March 19 and rent leaves $300 short on March 12. Use €1,000 minimum and the low returns to $800.

#### Drafts the client message

A €1,000 advance by March 11 and €2,000 on March 19, ready to copy. Nothing is sent.

#### Tracks monthly renewals

Daykeel finds repeat charges and lets you skip one inside a single scenario.

#### Checks the ledger on a schedule

Reviews run daily, weekly or monthly while the app is open, with no provider requests.

#### Takes questions out loud

Hold Space to talk and let go to transcribe. Check names, dates and amounts before you send.

```text
PLANS FRAGMENTS (no box in a box; card--open on the light page)
Wide (span-8): the Studio balance chart, step-after line, reserve dashed at $800, red label "Mar 12 · -$300" on the point, under it the kit slider "Advance" €0 -> €1,000 ("Use €1,000 minimum"), label turning to "Mar 12 · $800"; data-ui-loop; pause disc beside the title.
Small 1: draft message card: "Draft client message" · "€1,000 by March 11 · €2,000 on March 19" · Copy (held still).
Small 2: kit toggles rewritten: "Music renewal · Apr 15" (on), "Skip in this scenario" (off) (held).
Small 3: kit checklist/toggles: Reviews: "Cash flow · Weekly", "Upcoming bills · Daily", "Possible issues · Monthly" (held).
Small 4: the voice pill as the app draws it: "Release Space to transcribe" with level bars and "0:02" (held still; level bars only inside the loop rules, so static here).
```

## Draft: layouts

### How Daykeel draws a layout in 3 steps

Every decision view renders with the official OpenUI packages, pinned at version 1.3.1.

#### Writes an OpenUI Lang program

The model picks Daykeel's registered components. The program carries no amounts, labels or data.

#### Checks it against the allowlist

Queries, actions and expressions fail. A layout holds 32 statements and 1,800 characters at most.

#### Draws figures from your ledger

The Renderer shows each statement as it streams. Components read their numbers from the local forecast.

```text
LAYOUTS FRAGMENTS (step-num on each card: the order is the content)
1 code (DM Mono), the README/catalog example program:
  root = Decision([verdict, board])
  verdict = VerdictBanner("purchase")
  board = Dashboard([a, b, c])
  a = FilterBar(["period", "status"])
  b = Row([e, f, g])
  c = Grid([h, i])
  h = Chart("categories", "donut")
  i = Chart("balances", "line")
2 checklist: "Registered components only" ✓ · "Catalog keys and references" ✓ · "No amounts or labels" ✓ · "32 statements, 1,800 characters" ✓
3 stat: Closing balance $3,000 · Lowest balance $2,500 · Reserve $800 (Metric rows as the Renderer shows them)
```

## Draft: privacy

### What your model provider sees

Calculations, charts, row links and next steps run on this device. Keep private details out of typed questions.

Sent to your provider: your message, the date, the workspace type and up to six recent turns.

Kept on this device: the ledger, each calculation and up to 24 saved turns, in plain text.

Voice: audio goes to your provider for transcription only, and any temporary copy is deleted.

Payments: Daykeel cannot start a payment, cancel a service or send a message.

```text
PRIVACY FRAGMENT (frame--split right; kit toggles rewritten; held still)
"Sharing permissions": Explain totals automatically (off) · Send after speaking (off) · Hold Space to talk (on)
Under it the app's own footnote line: "Your provider gets your question and up to six recent questions and replies. Calculations, charts and links stay here unless you choose to share them." and the chip "Sends question + recent turns".
Rows on the left are a .rows list (label 16/500 in ink, value 16/24), each closed by a 1px rule.
```

## Draft: models

### Runs on your own model account

ChatGPT through the Codex CLI is the default. Sign in to Claude Code or OpenCode, or paste an API key; keys are encrypted on your machine.

Sign in with a CLI

ChatGPT · Codex · Claude Code · OpenCode

Paste an API key

OpenAI · Anthropic · Google Gemini · OpenRouter · Groq · Mistral · DeepSeek · xAI

## FAQ

### Questions

About money, data and setup.

Read the full README

#### Can Daykeel move money or cancel a service?

No. It cannot start a payment, cancel a service or send a message. Approve change edits the plan on this device.

#### Does it connect to my bank?

No. Import a CSV of up to 500 transactions per account, or enter them by hand.

#### What do I need to run it?

Node 24 or newer and npm. Run npm ci, then npm run dev, and open 127.0.0.1:3000.

#### Does it work on a phone?

Android and iOS builds share the same engine, and a phone can pair with your desktop. Voice input is not on phones yet.

#### Where are my plans stored?

In this browser's local storage, in plain text. Backup and restore move them between devices.

## Close

### Run Daykeel on your own machine

Node 24 and npm. The sample plans work before you connect a model.

Get Daykeel on GitHub

## Footer

Cash flow, day by day.

Product: Answers · Plans · Layouts

Privacy: What is sent · Voice

Models: Providers · Questions

Project: GitHub · README

© 2026 Daykeel. Independent project built with OpenUI; Thesys Inc. and T3 Tools Inc. are not affiliated with it.

Product names and logos are trademarks of their owners.

```text
DESIGNEER PICKS (two; each from its public source at a pinned version/commit, licence kept, credited in site/README.md)
1. NumberFlow - @number-flow/react 0.6.2 (npm; source https://github.com/barvian/number-flow), MIT, (c) 2024 Maxwell Barvian.
   Where: #answers frame - the proposal card's "Projected low" and the current plan's "Lowest balance" roll -$300 -> $900 on Buy on Mar 20 instead / Approve change, and back on Reject or Undo.
   Why it obeys: it moves only on a click (a click swap, 500 ms, ease-out, no overshoot: spinTiming/transformTiming set to the kit's --m-ease-enter); the final figure is in the server-rendered HTML; respectMotionPreference stays on, so reduced motion jumps; no scroll or load trigger, so it is not the page's one count; no loop, no blink. Same version as the app (npm cache reuse) and as the app's own amount transitions.
2. Prompt Kit - ibelick/prompt-kit at 5a9496635cc0e1bf7679fe2a9e35d9b36b99c08a, components/prompt-kit/prompt-suggestion.tsx and prompt-input.tsx (https://github.com/ibelick/prompt-kit/tree/5a9496635cc0e1bf7679fe2a9e35d9b36b99c08a/components/prompt-kit), MIT (LICENCE.md at that commit), (c) ibelick.
   Where: PromptSuggestion for the next-step chips in the #answers frame (each a real button that sends its fixed request into the thread, as the app's next steps do); PromptInput's layout for the composer row drawn at the foot of the hero window and the answers frame (static, inside the picture).
   Why it obeys: the app's own composer and suggestions are adapted from this exact commit, so the window stays the app's own UI; rewritten to plain CSS on the kit's .ui tokens (no Tailwind); nothing moves but the kit's hover layer; no carousel, tilt, timed tab, scroll fade or violet.
Rejected: Motion Primitives (TransitionPanel/AnimatedBackground: the kit's tabs and click swap already do it, and motion adds ~35 KB); Evil Charts and Tremor (the kit's stat fragment and hand-built SVG match the app's own charts; recharts weight); paper-shaders and magic-ui grounds/beams (the kit's effects and diagrams win); lucide-animated, react-bits text effects (hover motions outside motion.md's list, blinking).
```

```text
PHOTOGRAPHS
None planned, no stand-ins. A software page shows people or customers only when the brief has them; Daykeel's brief has none, so the app's own UI carries every section. The client's illustration brand/art/crossing.png (and social/presentation-cover.png) is not placed: the dealt close-type takes no picture and the hero's ground is the effect. share.jpg = the hero tile from shoot.mjs (step 5). Report: the photographs the client could supply later (none needed).

TYPE NOTE
The dealt pairing (Instrument Sans + DM Mono) sets the page; the brand's Inter stays only inside the outlined logo SVGs (no Inter font file loads: layout-v4.md "never Inter"). The rebuilt app UI in the windows uses the page's text face so the page loads at most four font files.

NEXT.JS NOTE (for the build)
site/ is its own Next app (next 16.5.3, react 19.3.1, react-dom 19.3.1), next.config output: 'export', images unoptimized; the kit copied into site/public/assets and loaded as plain files; checked on out/index.html with --root out; dev server only on port 3110.
```

```text
:root BLOCK (start.mjs brand --page software --bg "#FFF5DF" --ink "#081B39" --accent "#194BE7" --type instrument --radius sharp), exactly as printed:
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wdth,wght@75..100,400..700&family=DM+Mono:wght@400;500&display=swap" rel="stylesheet">
<link rel="stylesheet" href="assets/system.css">
<link rel="stylesheet" href="assets/ui/cards.css">
<link rel="stylesheet" href="assets/motion/motion.css">
<link rel="stylesheet" href="assets/backgrounds/backgrounds.css">
<link rel="stylesheet" href="assets/layout/layout.css">
<link rel="stylesheet" href="assets/icons/icon.css">
<!-- <html lang="en" data-radius="sharp">; keep this <style> after the links: layout.css resets --ly-scale -->
<style>
:root {
  --p-bg: #fff5df; --p-surface: #f1e9d6; --p-ink: #081b39; --p-muted: #5c6777;
  --p-accent: #194be7; --p-accent-ink: #fff5df; --p-action: #194be7; --p-action-ink: #fff5df;
  --p-inv-bg: #081b39; --p-inv-surface: #162844; --p-inv-ink: #fff5df; --p-inv-muted: #989b9e;
  --p-inv-accent: #fff5df; --p-inv-accent-ink: #081b39; --p-inv-action: #fff5df; --p-inv-action-ink: #081b39;
  --font-display: "Instrument Sans", system-ui, sans-serif;
  --font-text: "Instrument Sans", system-ui, sans-serif;
  --font-mono: "DM Mono", ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
  --display-weight: 500;
  --display-tracking: -0.028em;
  --display-tracking-xl: -0.036em;
  --display-stretch: 96%;
  --ly-scale: 1.04;
}
</style>
```

```text
DEAL OUTPUTS, KEPT AS PRINTED
deal.mjs --type software --has ui:
  hero: centred (Centred headline over one window (x.ai's hero)); h1 --ly-h1 72 / 40px, leading 1.02, at most 2 / 3 lines, 36 characters;
  text centred on the page axis, max 880, h1 max 16ch; frame span-12 (1280), 32 under the buttons, down to the hero's foot, last 18% fading (mask from 82%);
  1440: pill 32 at y 120, 16, h1 72 on 2 lines, 16, lead 20/30 grey on 2 lines max 52ch, 28, buttons 44 (centred); window 880 wide, 32 under the frame's top; the exchange ends 278px into the frame, above the fade;
  390: frame 342 x what the words leave (at least 240), fading over its last 28px; window's list column, bar's right label and tool line hidden;
  moment: a loop inside the window (question stays; tool line, answer and actions arrive about 0.9 s apart, hold 2.4 s); moments: cursor-spotlight; grounds: deep, topglow; effects: painterly-landscape, gradient-mesh, grain-gradient, aurora-curtains.
start.mjs deal --page software --trade fintech: palettes white-mint-tiles, cool-white-slate, mint-pink-accounts (replaced by the client's colours through brand); type instrument (first), funnel, reddit.
effects.mjs pick --slots hero --quiet --seed 1219: 1. hero grain-gradient.   --slots card --family grain: "pick: no effects match these filters" (slot dropped).
moments.mjs pick --page software --count 2 --fits section,statement --effects grain-gradient: seed 8d1bd107, live WebGL contexts 1 of 4; 1. iris-opens (transition · section · scroll); 2. liquid-type (liquid · hero/statement · pointer).
one-liner (software lists + lit ground): nav-cards · footer-columns · close-type · surface-pairs · arrow · stack · sky.
backgrounds pick.mjs --type software --sections answers,statement,features,openui,privacy:surface,providers,faq --mode light --effect: page flat; answers plain; statement plain; features plain; openui bg-mist; privacy (its own ground); providers bg-band; faq plain.  (features = #plans, openui = #layouts, providers = #models, faq = #questions)
```
