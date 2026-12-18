// DEVELOPMENT ONLY. This entry is absent from app.asar. An isolated profile
// supplies fictional Studio data. Nothing listens outside this computer.
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { randomBytes } = require("node:crypto");
const out = path.join(__dirname, "smoke-output");
const save = (name, text) => fs.writeFileSync(path.join(out, name), text);

if (require.main === module) {
  const id = randomBytes(16).toString("hex");
  const dataRoot = path.join(os.tmpdir(), "what-if-check-" + id);
  const profile = path.join(dataRoot, "What If");
  fs.mkdirSync(dataRoot);
  fs.mkdirSync(out, { recursive: true });
  save("desktop-link.txt", "");
  delete process.env.ELECTRON_RUN_AS_NODE;
  const child = require("node:child_process").spawn(
    require("electron"),
    ["."],
    {
      cwd: __dirname,
      windowsHide: true,
      stdio: "inherit",
      env: {
        ...process.env,
        WHAT_IF_DESKTOP_SMOKE: id,
        WHAT_IF_EMULATOR: "1",
        WHAT_IF_ONE_CALL: process.argv.includes("--live") ? "1" : "0",
      },
    },
  );
  process.on("SIGINT", () => child.kill());
  child.on("exit", (code) => {
    const resolved = fs.realpathSync(dataRoot);
    if (code || fs.existsSync(path.join(profile, "error.txt"))) {
      console.error("Fixture startup failed.");
    }
    if (
      path.dirname(resolved) === fs.realpathSync(os.tmpdir()) &&
      path.basename(resolved) === "what-if-check-" + id
    )
      fs.rmSync(resolved, { recursive: true, maxRetries: 5 });
    save("desktop-link.txt", "");
    process.exitCode = code ?? 1;
  });
} else {
  const { app } = require("electron");
  module.exports = (contents) => {
    let started = false,
      allowed = process.env.WHAT_IF_ONE_CALL === "1",
      changes = 0,
      previous;
    const timer = setTimeout(() => app.quit(), 10 * 60 * 1000);
    timer.unref();
    const snapshot = (name = "paired-studio.png") =>
      process.env.WHAT_IF_TEST_LINK !== "1" &&
      setTimeout(async () => {
        if (contents.isDestroyed()) return;
        const image = await contents.capturePage();
        if (!image.isEmpty()) save(name, image.toPNG());
      }, 500);
    return {
      interfaces: () => ["127.0.0.1"],
      aliases: ["10.0.2.2"],
      published(host, state) {
        if (!started) {
          const store = JSON.parse(state.store);
          if (
            store.current !== "Studio" ||
            state.selection.provider !== "codex"
          )
            return app.quit();
          started = true;
          void host.start("127.0.0.1").catch(() => app.quit());
        }
        if (previous !== state.store) {
          changes++;
          previous = state.store;
          snapshot();
          if (process.env.WHAT_IF_TEST_LINK !== "1")
            save("paired-events.json", JSON.stringify({ changes }));
        }
      },
      status(host, view) {
        if (view.state === "inviting") {
          save("desktop-link.txt", view.link.replace("127.0.0.1", "10.0.2.2"));
          console.log(
            "Isolated Studio desktop ready, use smoke-output/desktop-link.txt",
          );
        }
        if (view.state === "pending") {
          snapshot("paired-approval.png");
          setTimeout(async () => {
            if (!contents.isDestroyed() && host.status().state === "pending") {
              await contents.executeJavaScript(
                "[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Allow')?.click()",
              );
            }
          }, 1200);
        }
        if (view.state === "connected") {
          console.log("Test phone connected.");
          snapshot("paired-connected.png");
          setTimeout(async () => {
            if (!contents.isDestroyed()) {
              await contents.executeJavaScript(
                "document.querySelector('[aria-label=\"Close settings\"]')?.click()",
              );
              snapshot();
            }
          }, 1100);
        }
        if (view.state === "off") setTimeout(() => app.quit(), 100);
      },
      authorize(route, body) {
        if (
          !allowed ||
          route !== "/generate" ||
          body.question !== "Show the cash timeline" ||
          body.selection.provider !== "codex" ||
          !body.dates ||
          body.account
        )
          throw 403;
        allowed = false;
        console.log("One Codex Studio request authorized.");
      },
    };
  };
}
