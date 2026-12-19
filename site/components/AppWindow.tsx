// The hero's app-frame: Daykeel's own Ask Daykeel screen rebuilt as live HTML from the app
// (Studio workspace, Camera purchase decision, the q1 answer with its two live charts and next steps).
// It is a picture inside the hero frame (role="img" on the frame), so every part is aria-hidden.
import { BalanceCard, DonutCard } from "./charts";
import { Chat, Compare, Folder, Pencil, Plan, Search } from "./glyphs";

export default function AppWindow() {
  return (
    <div className="ly-piece ui dk dk-win" aria-hidden="true">
      <div className="dk-win__side">
        <div className="dk-win__brand">
          <img src="/brand/lockup-white.svg" alt="" width="86" height="20" />
        </div>
        <ul className="dk-nav">
          <li className="is-on">
            <Chat /> Ask Daykeel
          </li>
          <li>
            <Pencil /> New decision
          </li>
          <li>
            <Search /> Search decisions
          </li>
        </ul>
        <p className="dk-nav__label">Workspace</p>
        <ul className="dk-nav dk-nav--list">
          <li className="dk-nav__ws">
            <Folder /> Studio
          </li>
          <li className="is-open">Camera purchase</li>
          <li>
            <i className="dk-dot" />
            Late payment
          </li>
        </ul>
      </div>
      <div className="dk-win__main">
        <div className="dk-win__bar">
          <span className="dk-crumb">
            <Folder /> Studio <i>/</i> <b>Camera purchase</b>
          </span>
          <span className="dk-spacer" />
          <span className="dk-barbtn">
            <Plan /> Plan
          </span>
          <span className="dk-barbtn">
            <Compare /> Compare
          </span>
        </div>
        <div className="dk-thread" data-ly-steps="900" data-ly-hold="2400">
          <div className="dk-q">Where is my money going, and when do I run lowest?</div>
          <div className="dk-tool" data-step="">
            <b>Spending analyst</b> · Local snapshot · v0
          </div>
          <div className="dk-ans" data-step="">
            <p className="dk-caption">
              Start with your biggest spending categories, then check when your projected balance reaches its
              lowest point.
            </p>
            <div className="dk-charts">
              <DonutCard />
              <BalanceCard />
            </div>
          </div>
          <div className="dk-next" data-step="">
            <span className="dk-chipbtn">
              <Plan /> Open as a plan
            </span>
            <span className="dk-chipbtn dk-chipbtn--plain">
              <Chat /> Explain results
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
