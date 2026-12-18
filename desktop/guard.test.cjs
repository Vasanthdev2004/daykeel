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
const { permitted } = require("./main.cjs");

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

// Voice input gets the microphone only for the local workspace page.
const home = "http://127.0.0.1:31415";
const page = { getURL: () => home + "/" };
const request = {
  isMainFrame: true,
  mediaTypes: ["audio"],
  requestingUrl: home + "/",
  securityOrigin: home + "/",
};
const check = {
  isMainFrame: true,
  mediaType: "audio",
  requestingUrl: home + "/",
  securityOrigin: home + "/",
};

test("the workspace page may record audio", () => {
  assert.equal(permitted("media", page, request, home), true);
  assert.equal(permitted("media", page, check, home), true);
  assert.equal(
    permitted("media", page, { ...check, requestingUrl: home + "/?q=1" }, home),
    true,
  );
});

test("the workspace page cannot use the camera", () => {
  for (const mediaTypes of [["video"], ["audio", "video"], []])
    assert.equal(
      permitted("media", page, { ...request, mediaTypes }, home),
      false,
    );
  for (const mediaType of ["video", "unknown", undefined])
    assert.equal(
      permitted("media", page, { ...check, mediaType }, home),
      false,
    );
  assert.equal(permitted("display-capture", page, request, home), false);
});

test("other pages cannot use the microphone", () => {
  for (const href of [
    "https://example.com/",
    "http://127.0.0.1:31416/",
    "http://localhost:31415/",
    "https://127.0.0.1:31415/",
    "http://user:secret@127.0.0.1:31415/",
    "about:blank",
    undefined,
  ]) {
    assert.equal(
      permitted("media", { getURL: () => href }, request, home),
      false,
    );
    for (const field of ["requestingUrl", "securityOrigin"]) {
      assert.equal(
        permitted("media", page, { ...request, [field]: href }, home),
        false,
      );
      assert.equal(
        permitted("media", page, { ...check, [field]: href }, home),
        false,
      );
    }
  }
  assert.equal(permitted("media", null, check, home), false);
});

test("clipboard writes keep their previous policy", () => {
  for (const contents of [page, { getURL: () => "https://example.com/" }, null])
    assert.equal(
      permitted("clipboard-sanitized-write", contents, {}, home),
      true,
    );
  for (const permission of [
    "clipboard-read",
    "geolocation",
    "notifications",
    "openExternal",
  ])
    assert.equal(permitted(permission, page, request, home), false);
});
