// Protect the persistent browser origin when another process owns the port.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { tmpdir } = require("node:os");
const { createServer } = require("node:http");
const { randomBytes, randomInt } = require("node:crypto");
const { spawn } = require("node:child_process");
const { once } = require("node:events");

test("Daykeel honors the previous desktop profile and refuses a busy saved port", async (t) => {
  const id = randomBytes(16).toString("hex");
  const dataRoot = path.join(tmpdir(), "what-if-check-" + id);
  const profile = path.join(dataRoot, "What If");
  fs.mkdirSync(dataRoot);
  fs.mkdirSync(profile);
  let attempts = 0;
  const other = createServer((req, res) => {
    attempts++;
    res.writeHead(403).end();
  });
  t.after(() => {
    other.close();
    const folder = fs.realpathSync(dataRoot);
    if (
      path.dirname(folder) === fs.realpathSync(tmpdir()) &&
      path.basename(folder) === "what-if-check-" + id
    )
      fs.rmSync(folder, { recursive: true, maxRetries: 5 });
  });
  const port = randomInt(24000, 45000);
  other.listen(port, "127.0.0.1");
  await once(other, "listening");
  const address = path.join(profile, "loopback-port");
  fs.writeFileSync(address, String(port));
  const env = { ...process.env, WHAT_IF_DESKTOP_SMOKE: id };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(require("electron"), ["."], {
    env,
    cwd: __dirname,
    stdio: "ignore",
    windowsHide: true,
    timeout: 50000,
  });
  const [code] = await once(child, "exit");
  assert.equal(code, 1);
  assert.equal(attempts, 0);
  assert.equal(fs.existsSync(path.join(dataRoot, "Daykeel")), false);
  assert.equal(fs.readFileSync(address, "utf8"), String(port));
  assert.match(
    fs.readFileSync(path.join(profile, "error.txt"), "utf8"),
    /busy/,
  );
});
