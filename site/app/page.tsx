import AppWindow from "@/components/AppWindow";
import AnswersDemo from "@/components/AnswersDemo";
import Motion from "@/components/Motion";
import Nav from "@/components/Nav";
import { CopyCmd, Faq, Stat } from "@/components/Bits";
import { Heading, Split, Words, type Part } from "@/components/Split";
import {
  AskComposer,
  BuildArt,
  LedgerImport,
  Mascot,
  PairDesk,
  PairPhone,
  Phone,
  PhoneAnswer,
  PLATFORMS,
  PlatformMark,
} from "@/components/Devices";
import {
  Allowlist,
  DraftMessage,
  LangProgram,
  MetricRows,
  Renewals,
  ReviewsPane,
  SharingPermissions,
  ShortfallLoop,
  VoicePill,
} from "@/components/Fragments";

// Every fact on this page comes from the repo README (Ask Daykeel, Voice input, Build for each
// platform, Desktop and mobile, Built with OpenUI) and the app's own sample data.
const REPO = "https://github.com/Vasanthdev2004/daykeel";
const MAIN = "Get Daykeel on GitHub";

const ABOUT =
  "Daykeel is a cash-flow planner that runs on your own computer. Import a CSV or type in your bills and invoices, then ask a question in plain words. Daykeel works out your balance for every day ahead and answers with live charts, linked rows and next steps. Your plan changes only when you choose Approve change.";

// the same sentence in parts, for the reveal: the pictures and the button sit between its words
const ABOUT_PARTS: Part[] = [
  "Daykeel",
  { img: "boat" },
  "is a cash-flow planner that runs on your own",
  { img: "ic-device" },
  "computer. Import a CSV",
  { img: "stack" },
  "or type in your bills and invoices, then ask",
  { img: "ic-voice" },
  "a question in plain words. Daykeel works out your balance for every day ahead",
  { img: "day-20" },
  "and answers with live charts",
  { spark: true, tight: true },
  ", linked rows and next steps. Your plan changes only when you choose",
  { pill: "Approve change", tight: true },
  ".",
];

const Arrow = () => (
  <span className="v-btn__chip" aria-hidden="true">
    <svg viewBox="0 0 16 16" width="14" height="14">
      <path d="M3 8h10M9 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  </span>
);

// what each provider does in Daykeel (README, Voice input): every one writes answers and layouts;
// the ones marked voice also transcribe a held-Space question
type Provider = { name: string; file: string; icon: string; shape?: string; voice: boolean; note?: string };
const cli: Provider[] = [
  { name: "ChatGPT · Codex", file: "openai.svg", icon: "logos:openai-icon", shape: "ic-ink", voice: true, note: "Default" },
  { name: "Claude Code", file: "claude-code.svg", icon: "logos:claude-code", shape: "ic-land", voice: false },
  { name: "OpenCode", file: "opencode-icon.svg", icon: "logos:opencode-icon", shape: "ic-tall", voice: false },
];
const keys: Provider[] = [
  { name: "OpenAI", file: "openai.svg", icon: "logos:openai-icon", shape: "ic-ink", voice: true },
  { name: "Anthropic", file: "anthropic.svg", icon: "logos:anthropic-icon", shape: "ic-land ic-ink", voice: false },
  { name: "Google Gemini", file: "gemini.svg", icon: "logos:google-gemini-icon", voice: true },
  { name: "OpenRouter", file: "openrouter.svg", icon: "logos:openrouter-icon", voice: true },
  { name: "Groq", file: "groq.svg", icon: "logos:groq", shape: "ic-wide", voice: true },
  { name: "Mistral", file: "mistral.svg", icon: "logos:mistral-ai-icon", voice: true },
  { name: "DeepSeek", file: "deepseek.svg", icon: "logos:deepseek-icon", shape: "ic-land", voice: false },
  { name: "xAI", file: "x-ai.svg", icon: "logos:x-ai", shape: "ic-wide ic-ink", voice: true },
];

function ProviderTile({ p }: { p: Provider }) {
  const wide = p.shape?.includes("ic-wide");
  return (
    <li className="v-prov">
      <span className={wide ? "v-prov__icon v-prov__icon--wide" : "v-prov__icon"}>
        <img
          className={`ic ${p.shape ?? ""}`.trim()}
          src={`/assets/icons/${p.file}`}
          alt=""
          data-icon={p.icon}
          width={wide ? 64 : 32}
          height={wide ? (p.file === "groq.svg" ? 18 : 24) : 32}
          loading="lazy"
        />
      </span>
      <span className="v-prov__name">{p.name}</span>
      <span className="v-prov__tags">
        {p.note ? <span className="v-tag v-tag--on">{p.note}</span> : null}
        <span className="v-tag">Text</span>
        {p.voice ? <span className="v-tag">Voice</span> : null}
      </span>
    </li>
  );
}

const builds: { name: string; what: string; cmd: string; idx: number; art: "desk" | "phone" | "web" }[] = [
  { name: "Windows", what: "Portable EXE with voice input", cmd: "npm run build:windows", idx: 0, art: "desk" },
  { name: "macOS", what: "DMG for your Mac\u2019s chip", cmd: "npm run build:mac", idx: 1, art: "desk" },
  { name: "Android", what: "Debug APK", cmd: "npm run build:android", idx: 2, art: "phone" },
  { name: "iOS", what: "Simulator app from Xcode", cmd: "npm run build:ios", idx: 3, art: "phone" },
];

const privacy: { icon: string; name: string; text: string }[] = [
  { icon: "send", name: "Sent to your provider", text: "Your message, the date, the workspace type and up to six recent turns." },
  { icon: "device", name: "Kept on this device", text: "The ledger, each calculation and up to 24 saved turns per decision, in plain text." },
  { icon: "voice", name: "Voice", text: "Audio goes only to the provider you pick, under its data policy. Any temporary copy on this computer is deleted." },
  { icon: "choose", name: "Only when you choose", text: "Explain results shares one excerpt. Explain totals sends cash-flow totals." },
  { icon: "nopay", name: "Payments", text: "Daykeel cannot start a payment, cancel a service or send a message." },
];

const faq: [string, string][] = [
  [
    "Can Daykeel move money or cancel a service?",
    "No. It cannot start a payment, cancel a service or send a message. Approve change edits the plan on this device.",
  ],
  ["Does Daykeel connect to my bank?", "No. Import a CSV of up to 500 transactions per account, or enter them by hand."],
  ["What do I need to run Daykeel?", "Node 24 or newer and npm. Run npm ci, then npm run dev, and open 127.0.0.1:3000."],
  [
    "Does Daykeel work on a phone?",
    "You can build an Android debug APK or an iOS simulator app from the repo. Both pair with the desktop app. There is no store release, and voice input is not on phones yet.",
  ],
  ["Where are my plans stored?", "In this browser\u2019s local storage, in plain text. Backup and restore move them between devices."],
  [
    "Does Daykeel handle other currencies?",
    "Yes. Each entry keeps its own currency and dated rate. Automatic rates from Frankfurter stay off until you turn them on.",
  ],
];

const COMMANDS = ["git clone https://github.com/Vasanthdev2004/daykeel.git", "cd daykeel", "npm ci", "npm run dev"];

export default function Page() {
  return (
    <>
      <div className="v-progress" aria-hidden="true" />
      <Nav />

      <main id="main">
        <div className="v">
          {/* 1 hero: the category set across the screen, the app window standing up as you scroll */}
          <section className="v-hero" id="top" aria-labelledby="hero-h">
            <div className="v-hero__bg" aria-hidden="true">
              <i className="v-hero__glow" />
              <i className="v-hero__grid" />
            </div>
            <div className="v-wrap v-hero__head">
              <p className="v-chip" data-load="">
                Built with OpenUI 1.3.1
              </p>
              <h1 id="hero-h" className="v-display v-hero__title">
                <span className="v-sr">Cash-flow planner for freelancers</span>
                <Split text="Cash-flow" /> <br className="v-br-m" />
                <Split text="planner" /> <br className="v-br-d" />
                <Split text="for" /> <br className="v-br-m" />
                <Split text="freelancers" />
              </h1>
              <p className="v-hero__lead" data-load="">
                You finish March with $3,000. Why are you $300 short when rent is due March 12?
                Try a photographer&rsquo;s plan in your browser. No sign-in or API key needed.
              </p>
              <div className="v-hero__cta" data-load="">
                <a className="v-btn" href="/try/">
                  Try the late invoice
                  <Arrow />
                </a>
                <a className="v-btn v-btn--ghost" href="#how">
                  See how it works
                </a>
              </div>
              <ul className="v-runs" data-load="" aria-label="Apps for Windows, macOS, Android and iOS">
                {PLATFORMS.map((p) => (
                  <li key={p.name}>
                    <PlatformMark p={p} size={16} />
                    {p.name}
                  </li>
                ))}
              </ul>
              <Mascot name="day-12" size={170} className="v-hero__m1" speed={0.5} mouse={1.6} eager />
              <Mascot name="day-20" size={150} className="v-hero__m2" speed={0.9} mouse={-1.1} eager />
            </div>
            <div className="v-stage">
              <div className="v-stage__in">
                <div
                  className="v-stage__tilt hero__window"
                  role="img"
                  aria-label="Ask Daykeel in the Studio sample: a spending donut, a balance chart and next steps under the question, with the same answer on a phone"
                >
                  <AppWindow />
                </div>
                <Phone className="v-stage__phone">
                  <PhoneAnswer />
                </Phone>
                <Mascot name="day-19" size={160} className="v-stage__m" speed={1.2} mouse={2} eager />
              </div>
            </div>
          </section>

          {/* 2 the line: two rows of giant type that slide against each other with the scroll */}
          <section className="v-band" aria-labelledby="band-h">
            <h2 id="band-h" className="v-sr">
              Answers are things to click.
            </h2>
            <div className="v-band__row v-display" aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <span key={i}>
                  Answers are things to click
                  <img src="/art/stack.webp" alt="" width="200" height="200" loading="lazy" />
                </span>
              ))}
            </div>
            <div className="v-band__row v-band__row--line v-display" aria-hidden="true">
              {[0, 1, 2, 3].map((i) => (
                <span key={i}>Charts · Linked rows · Next steps ·</span>
              ))}
            </div>
          </section>

          {/* 3 what it is: one paragraph that lights up word by word while the screen holds */}
          <section className="v-what" id="what" aria-labelledby="what-h">
            <div className="v-wrap">
              <h2 id="what-h" className="v-mono v-what__label">
                What Daykeel is
              </h2>
              <p className="v-what__p">
                <span className="v-sr">{ABOUT}</span>
                <Words parts={ABOUT_PARTS} />
              </p>
            </div>
          </section>
          <section className="v-stats" aria-label="Daykeel in four numbers">
            <div className="v-wrap">
              <div className="v-stats__grid">
                <Stat value={500} label="transactions per imported account" />
                <Stat value={3} label="local finance checks per question, at most" />
                <Stat value={11} label="ways to connect your own model" />
                <Stat value={4} label="app platforms: Windows, macOS, Android and iOS" />
              </div>
            </div>
          </section>

          {/* 4 how it works: the screen holds while three steps and their pictures change */}
          <section className="v-how" id="how" aria-labelledby="how-h">
            <div className="v-wrap v-how__in">
              <div className="v-how__head">
                <p className="v-mono">How it works</p>
                <Heading id="how-h" text="From a ledger to a decision" className="v-how__h" />
              </div>
              <div className="v-how__grid">
                <article className="v-step is-on" data-step="0">
                  <span className="v-step__n v-mono">01</span>
                  <h3>Bring your ledger</h3>
                  <div className="v-step__body">
                    <p>Import a CSV of up to 500 transactions per account, or enter them by hand. Nothing is added until you confirm.</p>
                  </div>
                  <i className="v-step__bar" aria-hidden="true" />
                </article>
                <div
                  className="v-vis is-on"
                  data-vis="0"
                  style={{ ["--fw" as string]: "600px" }}
                  role="img"
                  aria-label="The Import CSV preview with five sample transactions: a deposit, a client invoice, a camera purchase, a software renewal and rent"
                >
                  <LedgerImport />
                </div>

                <article className="v-step" data-step="1">
                  <span className="v-step__n v-mono">02</span>
                  <h3>Ask in plain words</h3>
                  <div className="v-step__body">
                    <p>Type the question, or hold Space and say it. The model writes one short caption and picks up to three local finance checks.</p>
                  </div>
                  <i className="v-step__bar" aria-hidden="true" />
                </article>
                <div
                  className="v-vis"
                  data-vis="1"
                  style={{ ["--fw" as string]: "540px" }}
                  role="img"
                  aria-label="The composer with the question Can I buy the camera on March 20, with four fixed checks above it"
                >
                  <AskComposer />
                </div>

                <article className="v-step" data-step="2">
                  <span className="v-step__n v-mono">03</span>
                  <h3>Click the answer</h3>
                  <div className="v-step__body">
                    <p>
                      Charts draw your current plan and a row with a day opens that day&rsquo;s calculation. A next step changes nothing until
                      you choose Approve change.
                    </p>
                  </div>
                  <i className="v-step__bar" aria-hidden="true" />
                </article>
                <div className="v-vis v-vis--tall" data-vis="2" style={{ ["--fw" as string]: "520px" }}>
                  <AnswersDemo />
                </div>
              </div>
            </div>
          </section>

          {/* 5 plans: five dark cards, each with the app's own part */}
          <section className="v-sec v-plans" id="plans" aria-labelledby="plans-h">
            <div className="v-wrap">
              <div className="v-head">
                <Heading id="plans-h" text="Plans that move with your bills" className="v-h2" />
                <p className="v-lead" data-reveal="">
                  Drag a date, split an invoice or pin the result. The charts always draw the current plan.
                </p>
              </div>
              <div className="v-bento" data-stagger="">
                <article className="v-card v-card--a">
                  <div className="v-card__text">
                    <h3>Fixes a shortfall on the plan&rsquo;s chart</h3>
                    <p>
                      Drag the invoice to March 19 and rent leaves $300 short on March 12. Choose Use €1,000 minimum and March 12 rises to
                      $800, the reserve.
                    </p>
                  </div>
                  <div
                    className="v-card__vis v-fit"
                    style={{ ["--fw" as string]: "600px" }}
                    data-m-loop=""
                    role="img"
                    aria-label="The Late payment plan's balance line dips to minus $300 on March 12; an advance of 1,000 euros lifts that day to $800"
                  >
                    <ShortfallLoop />
                  </div>
                </article>
                <article className="v-card v-card--b">
                  <div className="v-card__text">
                    <h3>Drafts the client message from your plan</h3>
                    <p>A €1,000 advance by March 11 and €2,000 on March 19, ready to copy. Nothing is sent.</p>
                  </div>
                  <div
                    className="v-card__vis v-fit"
                    role="img"
                    aria-label="A draft client message: 1,000 euros by March 11 and 2,000 euros on March 19, with a Copy button"
                  >
                    <DraftMessage />
                  </div>
                </article>
                <article className="v-card v-card--c">
                  <div className="v-card__text">
                    <h3>Tracks monthly renewals in the plan</h3>
                    <p>Daykeel finds repeat charges and lets you skip one inside a single scenario.</p>
                  </div>
                  <div
                    className="v-card__vis v-fit"
                    role="img"
                    aria-label="Subscriptions: the Music renewal on April 15 is planned, and a switch skips renewals in this scenario"
                  >
                    <Renewals />
                  </div>
                </article>
                <article className="v-card v-card--c">
                  <div className="v-card__text">
                    <h3>Runs reviews on a schedule</h3>
                    <p>Reviews run daily, weekly or monthly while the app is open, with no provider requests.</p>
                  </div>
                  <div
                    className="v-card__vis v-fit"
                    role="img"
                    aria-label="Reviews for cash flow, bills and subscriptions, and a transaction check, each on its own schedule"
                  >
                    <ReviewsPane />
                  </div>
                </article>
                <article className="v-card v-card--c">
                  <div className="v-card__text">
                    <h3>Takes questions out loud</h3>
                    <p>Hold Space to talk and let go to transcribe. Check names, dates and amounts before you send.</p>
                  </div>
                  <div className="v-card__vis v-fit" role="img" aria-label="The composer while Space is held: Release Space to transcribe, two seconds in">
                    <VoicePill />
                  </div>
                </article>
              </div>
            </div>
          </section>

          {/* 6 OpenUI: three steps on one line that draws itself */}
          <section className="v-sec v-openui" id="openui" aria-labelledby="openui-h">
            <div className="v-wrap">
              <div className="v-head">
                <Heading id="openui-h" text="How Daykeel draws a layout with OpenUI" className="v-h2" />
                <p className="v-lead" data-reveal="">
                  Every decision view renders with the official OpenUI packages, pinned at version 1.3.1.
                </p>
              </div>
              <div className="v-pipe">
                <div className="v-pipe__line" aria-hidden="true">
                  <i />
                </div>
                <div className="v-pipe__grid" data-stagger="">
                  <article className="v-ostep">
                    <span className="v-ostep__n">1</span>
                    <h3>Writes an OpenUI Lang program</h3>
                    <p>The model picks Daykeel&rsquo;s registered components. The program carries no amounts, labels or data.</p>
                    <div
                      className="v-ostep__vis v-fit"
                      style={{ ["--fw" as string]: "420px" }}
                      role="img"
                      aria-label="An OpenUI Lang program of eleven statements: a decision with a verdict banner, three metrics and a board of charts"
                    >
                      <LangProgram />
                    </div>
                  </article>
                  <article className="v-ostep">
                    <span className="v-ostep__n">2</span>
                    <h3>Checks the program against the allowlist</h3>
                    <p>Queries, actions and expressions fail. A layout holds 32 statements and 1,800 characters at most.</p>
                    <div className="v-ostep__vis v-fit" style={{ ["--fw" as string]: "420px" }} role="img" aria-label="A layout check with four rules passed">
                      <Allowlist />
                    </div>
                  </article>
                  <article className="v-ostep">
                    <span className="v-ostep__n">3</span>
                    <h3>Draws the plan&rsquo;s figures from your ledger</h3>
                    <p>The Renderer shows each statement as it streams. Components read their numbers from the local forecast.</p>
                    <div
                      className="v-ostep__vis v-fit"
                      style={{ ["--fw" as string]: "420px" }}
                      role="img"
                      aria-label="Metric rows: closing balance $3,000, lowest balance $2,500, reserve $800"
                    >
                      <MetricRows />
                    </div>
                  </article>
                </div>
              </div>
            </div>
          </section>

          {/* 7 apps: the desktop and the phone come together as the section scrolls in */}
          <section className="v-sec v-apps v-deep" id="apps" aria-labelledby="apps-h">
            <div className="v-wrap">
              <div className="v-head">
                <Heading id="apps-h" text="On your desk and in your pocket" className="v-h2" />
                <p className="v-lead" data-reveal="">
                  The desktop and phone apps share one workspace and one financial engine. Pair a phone to use the computer&rsquo;s ledger
                  and model; credentials stay on the computer.
                </p>
              </div>
              <div
                className="v-pair"
                data-m-loop=""
                role="img"
                aria-label="Pairing: the desktop's Devices screen shows a one-time QR code and the code 418 207; the phone shows the same code and waits for Allow"
              >
                <div className="v-pair__rings" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </div>
                <div className="v-pair__desk">
                  <PairDesk />
                </div>
                <div className="v-pair__link" aria-hidden="true">
                  <span />
                </div>
                <Phone className="v-pair__phone">
                  <PairPhone />
                </Phone>
              </div>
              <ul className="v-builds" data-stagger="">
                {builds.map((b) => (
                  <li className="v-build" key={b.name}>
                    <span className="v-build__icon">
                      <PlatformMark p={PLATFORMS[b.idx]} size={28} />
                    </span>
                    <BuildArt kind={b.art} />
                    <h3 className="v-display">{b.name}</h3>
                    <p>{b.what}</p>
                    <code>{b.cmd}</code>
                  </li>
                ))}
              </ul>
              <div className="v-pairsteps" data-reveal="">
                <ol>
                  <li>
                    <span>
                      <b>Connect phone</b> on the computer under Settings, Devices.
                    </span>
                  </li>
                  <li>
                    <span>
                      <b>Scan the one-time code</b> with the phone. It expires after 3 minutes.
                    </span>
                  </li>
                  <li>
                    <span>
                      <b>Match six digits</b> and choose Allow on the computer.
                    </span>
                  </li>
                </ol>
                <a className="v-link" href={`${REPO}#desktop-and-mobile`}>
                  Read the build and pairing steps
                </a>
              </div>
            </div>
          </section>

          {/* 8 privacy: what goes where, row by row */}
          <section className="v-sec v-privacy" id="privacy" aria-labelledby="privacy-h">
            <div className="v-wrap">
              <div className="v-head">
                <Heading id="privacy-h" text="What Ask Daykeel sends your model provider" className="v-h2" />
                <p className="v-lead" data-reveal="">
                  Calculations, charts, row links and next steps run on this device. Keep private details out of typed questions.
                </p>
              </div>
              <div className="v-privacy__grid">
                <ul className="v-rows" data-stagger="">
                  {privacy.map((r) => (
                    <li key={r.name} className="v-row">
                      <img className="v-row__ic" src={`/art/ic-${r.icon}.webp`} alt="" width={52} height={52} loading="lazy" />
                      <b>{r.name}</b>
                      <p>{r.text}</p>
                    </li>
                  ))}
                </ul>
                <div
                  className="v-privacy__vis"
                  data-reveal=""
                  role="img"
                  aria-label="Ask Daykeel and voice settings: Explain totals automatically off, Send after speaking off, Hold Space to talk on"
                >
                  <i className="v-blob" aria-hidden="true" />
                  <div className="v-fit" style={{ ["--fw" as string]: "420px" }} aria-hidden="true">
                    <SharingPermissions />
                  </div>
                  <Mascot name="day-31" size={150} className="v-privacy__m" speed={0.5} />
                </div>
              </div>
            </div>
          </section>

          {/* 9 models: every provider with its real mark */}
          <section className="v-sec v-models" id="models" aria-labelledby="models-h">
            <div className="v-wrap">
              <div className="v-head">
                <Heading id="models-h" text="Daykeel runs on your own model account" className="v-h2" />
                <p className="v-lead" data-reveal="">
                  ChatGPT through the Codex CLI is the default. Sign in to Claude Code or OpenCode, or paste an API key; keys are encrypted
                  on your machine.
                </p>
              </div>
              <div className="v-models__grid">
                <div className="v-group v-group--cli">
                  <p className="v-mono">Sign in with a CLI</p>
                  <ul data-stagger="">
                    {cli.map((p) => (
                      <ProviderTile p={p} key={p.name} />
                    ))}
                  </ul>
                </div>
                <div className="v-group">
                  <p className="v-mono">Paste an API key</p>
                  <ul data-stagger="">
                    {keys.map((p) => (
                      <ProviderTile p={p} key={p.name} />
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </section>

          {/* 10 questions */}
          <section className="v-sec v-faqs" id="faq" aria-labelledby="faq-h">
            <div className="v-wrap v-faqs__grid">
              <div className="v-faqs__side">
                <Heading id="faq-h" text="Questions" className="v-h2" />
                <p className="v-lead">About money, data and setup.</p>
                <a className="v-link" href={`${REPO}#readme`}>
                  Read the full README
                </a>
              </div>
              <Faq items={faq} />
            </div>
          </section>
        </div>
      </main>

      {/* 11 the close and the footer on one night ground */}
      <footer className="v-foot v-night" id="get" aria-labelledby="close-h">
        <div className="v-wrap">
          <div className="v-close">
            <Heading id="close-h" text="Run Daykeel on your own machine" className="v-close__h" />
            <Mascot name="boat" size={380} className="v-close__boat" speed={0.6} />
            <div className="v-close__row">
              <div className="v-term" data-reveal="">
                <div className="v-term__bar">
                  <i aria-hidden="true" />
                  <i aria-hidden="true" />
                  <i aria-hidden="true" />
                  <span>Terminal</span>
                  <CopyCmd text={COMMANDS.join("\n")} />
                </div>
                <pre>
                  {COMMANDS.map((c) => (
                    <span className="v-term__line" key={c}>
                      {c}
                    </span>
                  ))}
                  <span className="v-term__line v-term__line--c">open http://127.0.0.1:3000</span>
                </pre>
              </div>
              <div className="v-close__cta" data-reveal="">
                <p>Node 24 or newer and npm. The sample plans work before you connect a model.</p>
                <a className="v-btn v-btn--light v-btn--xl" href={REPO}>
                  {MAIN}
                  <Arrow />
                </a>
              </div>
            </div>
          </div>

          <div className="v-foot__cols">
            <div className="v-foot__brand">
              <a href="#top" aria-label="Daykeel, back to the top">
                <img src="/brand/lockup-white.svg" alt="" width="132" height="30" loading="lazy" />
              </a>
              <p>Cash flow, day by day.</p>
            </div>
            <div>
              <h3>Product</h3>
              <ul>
                <li>
                  <a href="/try/">Try the late invoice</a>
                </li>
                <li>
                  <a href="#how">How it works</a>
                </li>
                <li>
                  <a href="#plans">Plans</a>
                </li>
                <li>
                  <a href="#apps">Apps</a>
                </li>
              </ul>
            </div>
            <div>
              <h3>Privacy</h3>
              <ul>
                <li>
                  <a href="#privacy">What is sent</a>
                </li>
                <li>
                  <a href={`${REPO}#voice-input`}>Voice</a>
                </li>
              </ul>
            </div>
            <div>
              <h3>Built with</h3>
              <ul>
                <li>
                  <a href="#openui">OpenUI layouts</a>
                </li>
                <li>
                  <a href="#models">Models</a>
                </li>
                <li>
                  <a href="#faq">Questions</a>
                </li>
              </ul>
            </div>
            <div>
              <h3>Project</h3>
              <ul>
                <li>
                  <a href={`${REPO}/tree/main/src`}>Source code</a>
                </li>
                <li>
                  <a href={`${REPO}#run-locally`}>README</a>
                </li>
              </ul>
            </div>
          </div>
        </div>
        <div className="v-word v-display" aria-hidden="true">
          <Split text="Daykeel" />
        </div>
        <div className="v-wrap">
          <div className="v-foot__legal">
            <span>&copy; 2026 Daykeel. Independent project built with OpenUI; Thesys Inc. and T3 Tools Inc. are not affiliated with it.</span>
            <span>Product names and logos are trademarks of their owners.</span>
          </div>
        </div>
      </footer>

      <Motion />
    </>
  );
}
