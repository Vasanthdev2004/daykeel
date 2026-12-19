// The pictures inside the cards below the hero: pieces of Daykeel's own interface (dark, as the app is)
// and the kit's fragments rewritten with the app's real labels. Everything here is a picture inside a
// card, so each piece is aria-hidden and its card's words carry the meaning.
import { shortfallPaths } from "./charts";
import { Calendar, Chat, Copy, Doc, Mic, Plan, Search } from "./glyphs";

const arrow = (
  <svg className="m-arrow" viewBox="0 0 12 12" aria-hidden="true">
    <path className="m-arrow__stem" d="M1 6h8" />
    <path className="m-arrow__head" d="M4.5 2.5 8 6l-3.5 3.5" />
  </svg>
);
export const Arrow = () => arrow;

/* ---------------------------------------------------------------- nav menu cards */
export function MenuAsk() {
  return (
    <div className="ui dk dk-mini" aria-hidden="true">
      <div className="dk-q dk-q--small">When do I run lowest?</div>
      <div className="dk-mini__row">
        <span className="dk-chipbtn">
          <Plan /> Open as a plan
        </span>
        <span className="dk-chipbtn dk-chipbtn--plain">
          <Chat /> Explain results
        </span>
      </div>
    </div>
  );
}

export function MenuPlans() {
  const w = 300;
  const h = 90;
  const p = shortfallPaths(w, h);
  return (
    <div className="ui dk dk-mini" aria-hidden="true">
      <p className="dk-mini__title">Late payment</p>
      <svg className="dk-mini__chart" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none">
        <path d={`M0 ${p.reserve.toFixed(1)} H${w}`} className="dk-ln-reserve" vectorEffect="non-scaling-stroke" />
        <path d={p.late} className="dk-ln-late" vectorEffect="non-scaling-stroke" />
      </svg>
      <p className="dk-mini__low">Mar 12 · -$300</p>
    </div>
  );
}

export function MenuCompose() {
  return (
    <div className="ui dk dk-mini" aria-hidden="true">
      <div className="dk-mini__field">
        <Search /> Compare spending with the reserve by week
      </div>
      <code className="dk-mini__code">
        root = Decision(<span>[</span>verdict, board<span>]</span>)
      </code>
    </div>
  );
}

/* ---------------------------------------------------------------- plans: the wide card's loop */
// The Late payment plan: the invoice dragged to Mar 19 leaves rent $300 short on Mar 12; the advance
// slider moves to EUR 1,000 ("Use €1,000 minimum") and the low returns to $800. One subject a cycle,
// transform and opacity only; the finished frame (the fixed plan) holds at --m-still.
export function ShortfallLoop() {
  const w = 520;
  const h = 150;
  const p = shortfallPaths(w, h);
  return (
    <div className="ui dk dk-short" aria-hidden="true">
      <div className="dk-card__head">
        <b>Balance over time</b>
        <span className="dk-muted">Late payment · Studio</span>
      </div>
      <div className="dk-short__plot">
        <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none">
          <path d={`M0 ${p.zero.toFixed(1)} H${w}`} className="dk-ln-zero" vectorEffect="non-scaling-stroke" />
          <path d={`M0 ${p.reserve.toFixed(1)} H${w}`} className="dk-ln-reserve" vectorEffect="non-scaling-stroke" />
          <path d={p.late} className="dk-ln-late dk-sw-a" vectorEffect="non-scaling-stroke" />
          <path d={p.fixed} className="dk-ln-fixed dk-sw-b" vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="dk-short__pt dk-short__pt--late dk-sw-a" style={{ left: `${(p.x12 / w) * 100}%`, top: `${(p.lowLate / h) * 100}%` }} />
        <span className="dk-short__pt dk-short__pt--fixed dk-sw-b" style={{ left: `${(p.x12 / w) * 100}%`, top: `${(p.lowFixed / h) * 100}%` }} />
        <span className="dk-short__label dk-short__label--late dk-sw-a" style={{ left: `${(p.x12 / w) * 100}%`, top: `${(p.lowLate / h) * 100}%` }}>
          Mar 12 · -$300
        </span>
        <span className="dk-short__label dk-short__label--fixed dk-sw-b" style={{ left: `${(p.x12 / w) * 100}%`, top: `${(p.lowFixed / h) * 100}%` }}>
          Mar 12 · $800
        </span>
        <span className="dk-short__reserve" style={{ top: `${(p.reserve / h) * 100}%` }}>
          Reserve $800
        </span>
      </div>
      <div className="dk-slider">
        <div className="dk-slider__top">
          <span>Advance</span>
          <output className="dk-slider__val">
            <span className="dk-sw-a">€0</span>
            <span className="dk-sw-b">€1,000</span>
          </output>
        </div>
        <div className="dk-slider__track">
          <i className="dk-slider__fill" />
          <span className="dk-slider__rail">
            <i className="dk-slider__thumb" />
          </span>
        </div>
        <span className="dk-chipbtn dk-chipbtn--plain dk-slider__min">Use €1,000 minimum</span>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- plans: small cards (held still) */
export function DraftMessage() {
  return (
    <div className="ui dk dk-pane" aria-hidden="true">
      <div className="dk-pane__head">
        <Doc /> <b>Draft client message</b>
        <span className="dk-spacer" />
        <span className="dk-chipbtn dk-chipbtn--plain">
          <Copy /> Copy
        </span>
      </div>
      <ul className="dk-pane__rows">
        <li>
          <span>Advance</span>
          <b>€1,000</b>
          <small>by March 11</small>
        </li>
        <li>
          <span>Balance</span>
          <b>€2,000</b>
          <small>on March 19</small>
        </li>
      </ul>
    </div>
  );
}

export function Renewals() {
  return (
    <div className="ui ui-panel ui-toggles" data-ui="toggles" data-ui-still="">
      <div className="ui-head">
        <svg className="ui-icon ui-toggles__ico" viewBox="0 0 16 16" aria-hidden="true">
          <rect x="2.5" y="3.5" width="11" height="10" rx="1.5" />
          <path d="M2.5 6.5h11M5.5 2v3M10.5 2v3" />
        </svg>
        <div className="ui-title">Subscriptions</div>
        <span className="ui-spacer" />
        <div className="ui-meta" data-tg-count>
          1 of 2 on
        </div>
      </div>
      <ul className="ui-toggles__list">
        <li className="ui-tg">
          <span className="ui-tg__text">
            <span className="ui-tg__label">Music renewal · Apr 15</span>
            <span className="ui-tg__sub">Planned charge in this scenario</span>
          </span>
          <button className="ui-switch is-on" type="button" role="switch" aria-checked="true" aria-label="Music renewal, April 15" tabIndex={-1}>
            <i />
          </button>
        </li>
        <li className="ui-tg">
          <span className="ui-tg__text">
            <span className="ui-tg__label">Skip renewals in this scenario</span>
            <span className="ui-tg__sub">No merchant is contacted</span>
          </span>
          <button className="ui-switch" type="button" role="switch" aria-checked="false" aria-label="Skip renewals in this scenario" tabIndex={-1}>
            <i />
          </button>
        </li>
      </ul>
    </div>
  );
}

export function ReviewsPane() {
  const rows: [string, string][] = [
    ["Cash flow", "Weekly"],
    ["Bills and subscriptions", "Daily"],
    ["Transaction check", "Monthly"],
  ];
  return (
    <div className="ui dk dk-pane" aria-hidden="true">
      <div className="dk-pane__head">
        <Calendar /> <b>Reviews</b>
        <span className="dk-spacer" />
        <span className="dk-muted">No provider requests</span>
      </div>
      <ul className="dk-pane__rows dk-pane__rows--sched">
        {rows.map(([name, when]) => (
          <li key={name}>
            <span>{name}</span>
            <span className="dk-sel">{when}</span>
            <i className="dk-switch is-on" />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function VoicePill() {
  return (
    <div className="ui dk dk-voice" aria-hidden="true">
      <div className="dk-voice__pill">
        <Mic />
        <span>Release Space to transcribe</span>
        <span className="dk-voice__bars">
          <i style={{ height: "40%" }} />
          <i style={{ height: "80%" }} />
          <i style={{ height: "55%" }} />
          <i style={{ height: "95%" }} />
          <i style={{ height: "35%" }} />
          <i style={{ height: "65%" }} />
        </span>
        <span className="dk-muted">0:02</span>
      </div>
      <div className="dk-voice__composer">
        <span className="dk-muted">Ask about your finances or describe a change…</span>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- layouts: the three steps */
export function LangProgram() {
  // the example program from src/lib/dashboard-catalog.ts (it passes the app's layout check);
  // the highlight walks the lines that place the charts
  return (
    <div className="ui ui-panel ui-code" data-ui="code" data-ui-loop="">
      <div className="ui-code__tabs">
        <span className="ui-code__tab is-on">
          <i className="ui-code__lang">OL</i>decision.openui
        </span>
        <span className="ui-spacer" />
        <span className="ui-chip ui-chip--plain ui-code__chip" data-code-chip>
          11 statements
        </span>
      </div>
      <pre className="ui-code__pre">
        <code>
          <span className="ui-code__ln is-mark" data-n="1">
            root = <span className="f">Decision</span>(<span className="p">[</span>verdict, board<span className="p">]</span>)
          </span>
          {"\n"}
          <span className="ui-code__ln" data-n="2" data-note="A banner for the purchase verdict.">
            verdict = <span className="f">VerdictBanner</span>(<span className="n">&quot;purchase&quot;</span>)
          </span>
          {"\n"}
          <span className="ui-code__ln" data-n="3">
            board = <span className="f">Dashboard</span>(<span className="p">[</span>a, b, c<span className="p">]</span>)
          </span>
          {"\n"}
          <span className="ui-code__ln" data-n="4">
            a = <span className="f">FilterBar</span>(<span className="p">[</span><span className="n">&quot;period&quot;</span>, <span className="n">&quot;status&quot;</span><span className="p">]</span>)
          </span>
          {"\n"}
          <span className="ui-code__ln" data-n="5">
            b = <span className="f">Row</span>(<span className="p">[</span>e, f, g<span className="p">]</span>)
          </span>
          {"\n"}
          <span className="ui-code__ln" data-n="6">
            e = <span className="f">Metric</span>(<span className="n">&quot;income&quot;</span>)
          </span>
          {"\n"}
          <span className="ui-code__ln" data-n="7">
            f = <span className="f">Metric</span>(<span className="n">&quot;expenses&quot;</span>)
          </span>
          {"\n"}
          <span className="ui-code__ln" data-n="8">
            g = <span className="f">Metric</span>(<span className="n">&quot;closing&quot;</span>)
          </span>
          {"\n"}
          <span className="ui-code__ln" data-n="9">
            c = <span className="f">Grid</span>(<span className="p">[</span>h, i<span className="p">]</span>)
          </span>
          {"\n"}
          <span className="ui-code__ln" data-n="10" data-note="Spending by category, as a donut.">
            h = <span className="f">Chart</span>(<span className="n">&quot;categories&quot;</span>, <span className="n">&quot;donut&quot;</span>)
          </span>
          {"\n"}
          <span className="ui-code__ln" data-n="11" data-note="Balances over the plan, as a line.">
            i = <span className="f">Chart</span>(<span className="n">&quot;balances&quot;</span>, <span className="n">&quot;line&quot;</span>)
          </span>
        </code>
      </pre>
      <div className="ui-code__hint" data-code-hint>
        <span className="ui-dot" />
        <span data-code-text>The decision holds a verdict and a board.</span>
      </div>
    </div>
  );
}

const tick = (
  <span className="ui-check__box">
    <svg viewBox="0 0 16 16">
      <path d="m4.5 8.2 2.3 2.3 4.7-5" />
    </svg>
  </span>
);

export function Allowlist() {
  const items = ["Registered components only", "Catalog keys and references", "No amounts or labels", "32 statements, 1,800 characters"];
  return (
    <div className="ui ui-panel ui-checks" data-ui="checklist" data-ui-still="">
      <div className="ui-checks__head">
        <div className="ui-title">Layout check</div>
        <span className="ui-spacer" />
        <div className="ui-meta" data-checks-count>
          4 of 4
        </div>
      </div>
      <div className="ui-checks__bar">
        <i data-checks-bar style={{ ["--k" as string]: 1 }} />
      </div>
      <ul className="ui-checks__list">
        {items.map((t) => (
          <li className="ui-check is-done" key={t}>
            {tick}
            <span className="ui-check__label">{t}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function MetricRows() {
  const rows: [string, string, string][] = [
    ["Closing balance", "$3,000", "Mar 31"],
    ["Lowest balance", "$2,500", "Mar 1"],
    ["Reserve", "$800", "Kept"],
  ];
  return (
    <div className="ui ui-panel dk-metrics" aria-hidden="true">
      <div className="ui-head">
        <div className="ui-title">Camera purchase</div>
        <span className="ui-spacer" />
        <div className="ui-meta">Mar 2027 · USD</div>
      </div>
      <ul>
        {rows.map(([k, v, d]) => (
          <li key={k}>
            <span>{k}</span>
            <b>{v}</b>
            <small>{d}</small>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------------------------------------------------------------- privacy: sharing permissions */
export function SharingPermissions() {
  const rows: [string, string, boolean][] = [
    ["Explain totals automatically", "One extra model call with cash flow totals", false],
    ["Send after speaking", "Sends the transcript right away", false],
    ["Hold Space to talk", "Release Space to transcribe", true],
  ];
  return (
    <div className="ui ui-panel ui-toggles dk-frag" data-ui="toggles" data-ui-still="">
      <div className="ui-head">
        <svg className="ui-icon ui-toggles__ico" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M8 1.8 13 4v3.6c0 3-2.1 5.4-5 6.6-2.9-1.2-5-3.6-5-6.6V4z" />
          <path d="m5.8 8 1.6 1.6 3-3.2" />
        </svg>
        <div className="ui-title">Ask Daykeel and voice</div>
        <span className="ui-spacer" />
        <div className="ui-meta" data-tg-count>
          1 of 3 on
        </div>
      </div>
      <ul className="ui-toggles__list">
        {rows.map(([label, sub, on]) => (
          <li className="ui-tg" key={label}>
            <span className="ui-tg__text">
              <span className="ui-tg__label">{label}</span>
              <span className="ui-tg__sub">{sub}</span>
            </span>
            <button className={on ? "ui-switch is-on" : "ui-switch"} type="button" role="switch" aria-checked={on} aria-label={label} tabIndex={-1}>
              <i />
            </button>
          </li>
        ))}
      </ul>
      <p className="dk-frag__note">
        Your provider gets your question and up to six recent questions and replies. Calculations, charts and links stay here unless you
        choose to share them.
      </p>
      <span className="dk-frag__chip">Sends question + recent turns</span>
    </div>
  );
}
