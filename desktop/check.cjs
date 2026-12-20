// A fixed, hidden self-check. Only invoked in a fresh temporary profile.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { setTimeout: wait } = require("node:timers/promises");

// Exercise the packaged worker, WASM core and model in a fresh local profile.
// Return to the decision so the optional dashboard check starts on the plan.
async function checkPlanningTools() {
  const button = (text) =>
    [...document.querySelectorAll("button")].find(
      (el) => el.textContent.trim() === text,
    );
  async function until(read, message) {
    for (let i = 0; i < 150; i++) {
      const value = read();
      if (value) return value;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(message);
  }
  for (const name of [
    "Stress test",
    "Snap & Plan",
    "Can I buy both?",
    "Financial replay",
  ])
    await until(() => button(name), "Missing planning tool " + name);
  button("Snap & Plan").click();
  (await until(() => button("Try sample receipt"), "Missing sample")).click();
  await until(
    () =>
      document.querySelector('[data-snap-plan] input[inputmode="decimal"]')
        ?.value === "249.95",
    "Packaged receipt scan failed",
  );
  button("Back to Today").click();
  (await until(() => button("Open the plan"), "Missing plan")).click();
  await until(() => document.querySelector(".verdict"), "Plan did not open");
  return true;
}

// Runs in the hidden renderer. Only the known Studio sample may be submitted,
// once, and only to the active Codex provider. Keep the response off disk.
async function generateSample() {
  const question =
    "Build a dashboard with a row of closing balance, lowest balance and expenses. Put a spending by category donut and balance area chart next to each other.";
  const input = document.querySelector(
    'textarea[aria-label="Ask a follow-up"]',
  );
  const article = document.querySelector("article.finance");
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const previews = [];
  const observer = new MutationObserver(() => {
    const count = Number(article.dataset.readyBlocks);
    if (count && count !== previews.at(-1)) previews.push(count);
  });
  observer.observe(article, {
    attributes: true,
    attributeFilter: ["data-ready-blocks"],
  });
  const start = performance.now();
  const original = window.fetch;
  let received = false,
    status = 0,
    chunks = 0,
    firstMs = 0,
    done = false;
  window.fetch = async (target, init) => {
    if (new URL(target, location.href).pathname !== "/api/generate")
      return original(target, init);
    const body = JSON.parse(init.body);
    if (
      received ||
      body.question !== question ||
      body.selection?.provider !== "codex" ||
      body.account ||
      body.dates?.purchase !== 8 ||
      body.dates?.invoice !== 5 ||
      body.previous
    )
      throw new Error("Unexpected sample or provider");
    received = true;
    const response = await original(target, init);
    status = response.status;
    if (response.ok) {
      const reader = response
        .clone()
        .body.pipeThrough(new TextDecoderStream())
        .getReader();
      void (async () => {
        let tail = "";
        try {
          for (;;) {
            const result = await reader.read();
            if (result.done) break;
            chunks++;
            if (!firstMs) firstMs = Math.round(performance.now() - start);
            tail = (tail + result.value).slice(-80);
            if (tail.includes("[DONE]")) {
              done = true;
              break;
            }
          }
        } finally {
          reader.releaseLock();
        }
      })();
    }
    return response;
  };
  try {
    Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      "value",
    ).set.call(input, question);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await sleep(100);
    document.querySelector('button[aria-label="Ask"]').click();
    await sleep(200);
    while (
      performance.now() - start < 95000 &&
      article.dataset.layoutPhase !== "ready"
    )
      await sleep(100);
    await sleep(350);
    return {
      status,
      chunks,
      firstMs,
      done,
      previews,
      doneMs: Math.round(performance.now() - start),
      charts: Array.from(
        article.querySelectorAll("[data-chart]"),
        (node) => node.dataset.chart,
      ),
      closing: !!article
        .querySelector('[data-metric="closing"]')
        ?.textContent.includes("$3,000"),
      ready: article.dataset.layoutPhase === "ready",
    };
  } finally {
    window.fetch = original;
    observer.disconnect();
  }
}

module.exports = async function check(contents, origin, profile) {
  const { app } = require("electron");
  assert.equal(app.getName(), "Daykeel");
  assert.equal(path.basename(profile), "What If");
  assert.equal(app.getPath("userData"), profile);
  assert.equal(app.getPath("sessionData"), profile);
  // Exercise the bundled certificate and TLS dependencies using loopback.
  const pair = require("./companion.cjs").companion({
    interfaces: () => ["127.0.0.1"],
    onStatus() {},
  });
  try {
    pair.publish({
      store: "{}",
      selection: { provider: "codex", model: "example" },
    });
    const invite = await pair.start("127.0.0.1");
    assert.match(invite.link, /&pin=[a-f0-9]{64}&token=/);
  } finally {
    pair.stop();
  }
  const noAccess = await fetch(origin + "/api/desktop");
  assert.equal(noAccess.status, 403);
  const generate = await fetch(origin + "/api/generate", {
    method: "POST",
    headers: {
      Origin: origin,
      "X-What-If": "1",
      "Content-Type": "application/json",
    },
    body: "{}",
  });
  assert.equal(generate.status, 403);
  const chat = await fetch(origin + "/api/agent", {
    method: "POST",
    headers: {
      Origin: origin,
      "X-What-If": "1",
      "Content-Type": "application/json",
    },
    body: "{}",
  });
  assert.equal(chat.status, 403);
  const ready =
    "!!document.querySelector('article.finance[data-layout-phase=ready]') && document.body.innerText.includes('Camera purchase')";
  for (let i = 0; i < 100 && !(await contents.executeJavaScript(ready)); i++)
    await wait(100);
  assert.equal(
    await contents.executeJavaScript(ready),
    true,
    "Workspace failed to hydrate",
  );
  assert.match(
    await contents.executeJavaScript("document.title"),
    /\bDaykeel\b/,
  );
  assert.equal(
    await contents.executeJavaScript(
      "typeof window.require + ':' + typeof window.process",
    ),
    "undefined:undefined",
  );
  assert.equal(
    await contents.executeJavaScript(
      "window.open('https://example.invalid/') === null",
    ),
    true,
  );
  assert.equal(
    await contents.executeJavaScript(
      "window.whatIfDesktop.status().then(host => host.state)",
    ),
    "off",
  );
  assert.equal(
    await contents.executeJavaScript(
      "typeof window.whatIfDesktop.onStatus(() => {})()",
    ),
    "undefined",
  );
  assert.equal(
    await contents.executeJavaScript(
      "window.whatIfDesktop.interfaces().then(ips => Array.isArray(ips) && !ips.includes('0.0.0.0') && !ips.includes('127.0.0.1'))",
    ),
    true,
  );
  // The mismatched model always fails locally before the CLI or provider is called.
  const status = await contents.executeJavaScript(`fetch('/api/generate',{
    method:'POST',headers:{'X-What-If':'1','Content-Type':'application/json'},
    body: JSON.stringify({selection:{provider:'codex',model:'what-if-invalid-test-model'},question:'Test',dates:{invoice:5,purchase:8,locked:false}})
  }).then(r=>r.status)`);
  assert.equal(status, 409);
  const agentStatus = await contents.executeJavaScript(`fetch('/api/agent',{
    method:'POST',headers:{'X-What-If':'1','Content-Type':'application/json'},
    body: JSON.stringify({agent:true,selection:{provider:'codex',model:'stale-agent-model'},question:'Test',personal:false,today:'2027-03-01',history:[]})
  }).then(r=>r.status)`);
  assert.equal(agentStatus, 409);
  assert.equal(
    await contents.executeJavaScript(
      "!!document.querySelector('header [aria-label=\"Ask Daykeel\"]')",
    ),
    true,
    "Missing Ask Daykeel action",
  );
  const planning = await contents.executeJavaScript(
    "(" + checkPlanningTools.toString() + ")()",
  );
  const cli = await contents.executeJavaScript(`fetch('/api/providers',{
    method:'POST',headers:{'X-What-If':'1','Content-Type':'application/json'},
    body: JSON.stringify({action:'status',provider:'codex'})
  }).then(r=>r.json())`);
  assert.equal(typeof cli.installed, "boolean");
  assert.equal(typeof cli.connected, "boolean");
  const first = !fs.existsSync(path.join(profile, "first.json"));
  let live;
  if (process.env.WHAT_IF_LIVE_DESKTOP === "1") {
    if (first) {
      assert.equal(
        cli.connected,
        true,
        "Codex must be signed in before the live check.",
      );
      live = await contents.executeJavaScript(
        "(" + generateSample.toString() + ")()",
      );
      fs.writeFileSync(path.join(profile, "stream.json"), JSON.stringify(live));
      assert.ok(
        live.ready &&
          live.done &&
          live.status === 200 &&
          live.closing &&
          live.charts.includes("donut") &&
          live.charts.includes("area"),
        "Live dashboard did not match: " + JSON.stringify(live),
      );
    } else {
      assert.equal(
        await contents.executeJavaScript(
          '!!document.querySelector("[data-slot=dashboard] [data-chart=donut]")',
        ),
        true,
        "Dashboard did not survive restart",
      );
    }
  }
  if (first)
    await contents.executeJavaScript(
      "localStorage.setItem('desktop-test', location.origin)",
    );
  assert.equal(
    await contents.executeJavaScript("localStorage.getItem('desktop-test')"),
    origin,
  );
  contents.session.flushStorageData();
  const capture = await contents.capturePage();
  if (!capture.isEmpty())
    fs.writeFileSync(path.join(profile, "window.png"), capture.toPNG());
  fs.writeFileSync(
    path.join(profile, first ? "first.json" : "second.json"),
    JSON.stringify({
      origin,
      hydrated: true,
      planning,
      sandboxed: true,
      tls: true,
      codexInstalled: cli.installed,
      codexConnected: cli.connected,
      outsideRequest: generate.status,
      inAppRequest: status,
      restored: !first,
      live,
    }),
  );
};
