// Device pictures for the hero and the apps section: Daykeel's phone app, its desktop pairing screen,
// the floating day tiles and the platform marks. Every part sits inside a frame that carries
// role="img" and an aria-label, so the parts themselves are aria-hidden.
// Facts come from the repo README (Desktop and mobile, Use the desktop from your phone).

import type { ReactNode } from "react";

export function Phone({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`dk-phone ${className}`.trim()} aria-hidden="true">
      <div className="dk-phone__screen">
        <div className="dk-phone__island" />
        <div className="dk-phone__status">
          <span>9:41</span>
          <span className="dk-phone__sig">
            <svg viewBox="0 0 18 12" width="16" height="11">
              <rect x="0" y="8" width="3" height="4" rx="1" fill="currentColor" />
              <rect x="5" y="5" width="3" height="7" rx="1" fill="currentColor" />
              <rect x="10" y="2" width="3" height="10" rx="1" fill="currentColor" />
              <rect x="15" y="0" width="3" height="12" rx="1" fill="currentColor" opacity=".4" />
            </svg>
            <svg viewBox="0 0 26 12" width="22" height="11">
              <rect x="0.5" y="0.5" width="22" height="11" rx="3" fill="none" stroke="currentColor" opacity=".5" />
              <rect x="2" y="2" width="16" height="8" rx="2" fill="currentColor" />
              <rect x="23.5" y="4" width="2" height="4" rx="1" fill="currentColor" opacity=".5" />
            </svg>
          </span>
        </div>
        {children}
      </div>
    </div>
  );
}

// the hero phone: Ask Daykeel answering the camera question (the Studio sample's Buy on Mar 20 instead)
export function PhoneAnswer() {
  return (
    <div className="dk-pa">
      <div className="dk-pa__bar">
        <img src="/brand/lockup-white.svg" alt="" width="70" height="16" />
        <span className="dk-pa__ws">Studio</span>
      </div>
      <p className="dk-pa__q">Can I buy the camera on March 20?</p>
      <p className="dk-pa__a">Buying on March 20 keeps every day above your $800 reserve.</p>
      <div className="dk-pa__card">
        <div className="dk-pa__metrics">
          <div>
            <small>Projected low</small>
            <b className="is-good">$900</b>
            <small>Mar 12</small>
          </div>
          <div>
            <small>Closing</small>
            <b>$3,000</b>
            <small>Mar 31</small>
          </div>
        </div>
        <svg className="dk-pa__chart" viewBox="0 0 200 64" preserveAspectRatio="none">
          <defs>
            <linearGradient id="pa-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#3b6cff" stopOpacity=".45" />
              <stop offset="1" stopColor="#3b6cff" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d="M0 22 H54 V40 H96 V30 H128 V14 H200 V64 H0 Z" fill="url(#pa-fill)" />
          <path d="M0 22 H54 V40 H96 V30 H128 V14 H200" fill="none" stroke="#3b6cff" strokeWidth="2" />
          <path d="M0 46 H200" stroke="#22c55e" strokeWidth="1.2" strokeDasharray="3 3" />
          <circle cx="75" cy="40" r="3.4" fill="#22c55e" />
        </svg>
      </div>
      <div className="dk-pa__actions">
        <span className="dk-pa__btn">Reject</span>
        <span className="dk-pa__btn dk-pa__btn--on">Approve change</span>
      </div>
      <div className="dk-pa__composer">
        <span>Ask Daykeel</span>
        <span className="dk-pa__send">
          <svg viewBox="0 0 12 12" width="11" height="11">
            <path d="M6 10V2M2.5 5.5L6 2l3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </div>
    </div>
  );
}

// a calendar day that floats beside the windows: the month strip, the day and what happens on it
export function DayTile({ day, label, tone, className = "" }: { day: string; label: string; tone: "bad" | "good" | "sun"; className?: string }) {
  return (
    <div className={`dk-day dk-day--${tone} ${className}`.trim()} aria-hidden="true">
      <span className="dk-day__month">Mar</span>
      <span className="dk-day__num">{day}</span>
      <span className="dk-day__label">{label}</span>
    </div>
  );
}

// a QR code drawn from a fixed seed: the one-time pairing link on the desktop's Devices screen
function qrCells(): [number, number][] {
  const out: [number, number][] = [];
  let s = 20261219;
  const n = 21;
  const finder = (x: number, y: number) =>
    (x < 8 && y < 8) || (x > n - 9 && y < 8) || (x < 8 && y > n - 9);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      if (!finder(x, y) && s % 100 < 47) out.push([x, y]);
    }
  return out;
}
const QR = qrCells();
function Finder({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <rect x={x} y={y} width="7" height="7" rx="1.6" fill="currentColor" />
      <rect x={x + 1} y={y + 1} width="5" height="5" rx="1" fill="#fff" />
      <rect x={x + 2} y={y + 2} width="3" height="3" rx=".6" fill="currentColor" />
    </g>
  );
}
export function QrCode() {
  return (
    <svg className="dk-qr" viewBox="-1 -1 23 23" aria-hidden="true">
      <rect x="-1" y="-1" width="23" height="23" rx="2" fill="#fff" />
      {QR.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x + 0.08} y={y + 0.08} width=".84" height=".84" rx=".2" fill="currentColor" />
      ))}
      <Finder x={0} y={0} />
      <Finder x={14} y={0} />
      <Finder x={0} y={14} />
    </svg>
  );
}

// the desktop's Settings → Devices screen while it invites a phone
export function PairDesk() {
  return (
    <div className="dk dk-pd" aria-hidden="true">
      <div className="dk-pd__chrome">
        <i />
        <i />
        <i />
        <span>Settings · Devices</span>
      </div>
      <div className="dk-pd__body">
        <div className="dk-pd__copy">
          <b>Connect phone</b>
          <p>Scan the one-time code with your phone camera. It expires in 3 minutes.</p>
          <div className="dk-pd__addr">
            <small>Local address</small>
            <span>192.168.1.24 · Home Wi-Fi</span>
          </div>
          <div className="dk-pd__code">
            <small>Check the code on both screens</small>
            <span>418 207</span>
          </div>
          <div className="dk-pd__btns">
            <span className="dk-pd__btn">Deny</span>
            <span className="dk-pd__btn dk-pd__btn--on">Allow</span>
          </div>
        </div>
        <QrCode />
      </div>
    </div>
  );
}

// the phone's side of the same pairing
export function PairPhone() {
  return (
    <div className="dk-pp">
      <div className="dk-pa__bar">
        <img src="/brand/lockup-white.svg" alt="" width="70" height="16" />
        <span className="dk-pa__ws">Devices</span>
      </div>
      <div className="dk-pp__ring">
        <svg viewBox="0 0 48 48" width="40" height="40">
          <rect x="6" y="10" width="36" height="24" rx="3" fill="none" stroke="currentColor" strokeWidth="2.4" />
          <path d="M16 40h16M24 34v6" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      </div>
      <b className="dk-pp__title">Connect to desktop</b>
      <p className="dk-pp__text">Match this code with the one on your computer.</p>
      <span className="dk-pp__code">418 207</span>
      <span className="dk-pa__btn dk-pa__btn--on dk-pp__go">Waiting for Allow…</span>
    </div>
  );
}

export type Platform = { name: string; icon: string; w: number; h: number; ink?: boolean };
export const PLATFORMS: Platform[] = [
  { name: "Windows", icon: "microsoft-windows-icon.svg", w: 40, h: 40 },
  { name: "macOS", icon: "apple.svg", w: 33, h: 40, ink: true },
  { name: "Android", icon: "android-icon.svg", w: 40, h: 23 },
  { name: "iOS", icon: "apple.svg", w: 33, h: 40, ink: true },
];

export function PlatformMark({ p, size = 22 }: { p: Platform; size?: number }) {
  const h = Math.round((size * p.h) / Math.max(p.w, p.h));
  const w = Math.round((size * p.w) / Math.max(p.w, p.h));
  return (
    <img
      className={`dk-pmark${p.ink ? " dk-pmark--ink" : ""}`}
      src={`/assets/icons/${p.icon}`}
      alt=""
      width={w}
      height={h}
      loading="lazy"
    />
  );
}

// a small device drawing for each platform card: a desktop window, a phone or a browser, each
// holding the plan's balance line above the reserve
export function BuildArt({ kind }: { kind: "desk" | "phone" | "web" }) {
  const line = "M0 26 H22 V40 H40 V32 H52 V18 H80";
  if (kind === "phone")
    return (
      <svg className="dk-art" viewBox="0 0 120 120" aria-hidden="true">
        <rect x="38" y="6" width="44" height="108" rx="10" className="dk-art__frame" />
        <rect x="52" y="11" width="16" height="4" rx="2" className="dk-art__dim" />
        <rect x="44" y="24" width="20" height="4" rx="2" className="dk-art__dim" />
        <g transform="translate(44 44) scale(.4)">
          <path d={line} className="dk-art__line" />
          <path d="M0 46 H80" className="dk-art__reserve" />
        </g>
        <rect x="44" y="76" width="32" height="10" rx="5" className="dk-art__btn" />
        <rect x="44" y="96" width="32" height="8" rx="4" className="dk-art__dim" />
      </svg>
    );
  if (kind === "web")
    return (
      <svg className="dk-art" viewBox="0 0 120 120" aria-hidden="true">
        <rect x="8" y="22" width="104" height="76" rx="8" className="dk-art__frame" />
        <path d="M8 38 H112" className="dk-art__rule" />
        <rect x="30" y="27" width="60" height="6" rx="3" className="dk-art__dim" />
        <circle cx="16" cy="30" r="2" className="dk-art__dot" />
        <circle cx="23" cy="30" r="2" className="dk-art__dot" />
        <g transform="translate(20 48) scale(1)">
          <path d={line} className="dk-art__line" />
          <path d="M0 46 H80" className="dk-art__reserve" />
        </g>
      </svg>
    );
  return (
    <svg className="dk-art" viewBox="0 0 120 120" aria-hidden="true">
      <rect x="6" y="18" width="108" height="72" rx="7" className="dk-art__frame" />
      <path d="M34 18 V90" className="dk-art__rule" />
      <rect x="12" y="26" width="16" height="4" rx="2" className="dk-art__dim" />
      <rect x="12" y="35" width="16" height="4" rx="2" className="dk-art__dim" />
      <rect x="12" y="44" width="16" height="4" rx="2" className="dk-art__dim" />
      <g transform="translate(40 34) scale(.86)">
        <path d={line} className="dk-art__line" />
        <path d="M0 46 H80" className="dk-art__reserve" />
      </g>
      <path d="M42 102 H78" className="dk-art__rule" />
      <path d="M60 90 V102" className="dk-art__rule" />
    </svg>
  );
}

// the clay day characters and the paper boat (generated art in /public/art, see README credits);
// speed and mouse feed the parallax in components/Motion.tsx
export function Mascot({
  name,
  size,
  className = "",
  speed,
  mouse,
  eager = false,
}: {
  name: string;
  size: number;
  className?: string;
  speed?: number;
  mouse?: number;
  eager?: boolean;
}) {
  return (
    <img
      className={`v-mascot ${className}`.trim()}
      src={`/art/${name}.webp`}
      alt=""
      width={size}
      height={size}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      draggable={false}
      data-speed={speed}
      data-mouse={mouse}
    />
  );
}

// the Import CSV preview with the five rows of the app's own sample file
// (public/sample-transactions.csv in the repo)
const SAMPLE: [string, string, string, string, boolean][] = [
  ["Mar 1", "Studio deposit", "income", "+$2,500", true],
  ["Mar 5", "Client invoice", "invoice", "+€3,000", true],
  ["Mar 8", "Camera purchase", "expense", "−$1,200", false],
  ["Mar 9", "Software renewal", "subscription", "−€200", false],
  ["Mar 12", "Studio rent", "bill", "−$1,600", false],
];
export function LedgerImport() {
  return (
    <div className="dk v-led" aria-hidden="true">
      <div className="v-led__head">
        <b>Import CSV</b>
        <span>sample-transactions.csv</span>
      </div>
      <div className="v-led__cols">
        <span>Date</span>
        <span>Description</span>
        <span>Kind</span>
        <span>Amount</span>
      </div>
      {SAMPLE.map(([date, what, kind, amount, plus], i) => (
        <div className="v-led__row" key={what} style={{ ["--i" as string]: i }}>
          <span>{date}</span>
          <span>{what}</span>
          <em>{kind}</em>
          <b className={plus ? "is-in" : undefined}>{amount}</b>
        </div>
      ))}
      <div className="v-led__foot">
        <svg viewBox="0 0 16 16" width="15" height="15">
          <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        5 transactions. Nothing is added until you confirm.
      </div>
    </div>
  );
}

// the composer with a typed question, the four fixed checks and the line of the running check
export function AskComposer({ children }: { children?: ReactNode }) {
  return (
    <div className="dk v-ask" aria-hidden="true">
      <div className="v-ask__chips">
        <span>Lowest point</span>
        <span>Where money goes</span>
        <span>Renewals</span>
        <span>Room to spend</span>
      </div>
      <div className="v-ask__box">
        <span className="v-ask__text">Can I buy the camera on March 20?</span>
        <div className="v-ask__row">
          <span className="v-ask__model">ChatGPT · Codex</span>
          <span className="v-ask__ic">
            <svg viewBox="0 0 16 16" width="14" height="14">
              <rect x="5.5" y="1.5" width="5" height="8" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
              <path d="M3 7.5a5 5 0 0 0 10 0M8 12.5v2" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            </svg>
          </span>
          <span className="v-ask__ic v-ask__ic--send">
            <svg viewBox="0 0 12 12" width="12" height="12">
              <path d="M6 10V2M2.5 5.5L6 2l3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
        </div>
      </div>
      <p className="v-ask__tool">
        <b>Spending analyst</b> · Local snapshot · v0
      </p>
      {children}
    </div>
  );
}
