const fs = require("node:fs");
const path = require("node:path");
const { tmpdir } = require("node:os");
const { spawnSync } = require("node:child_process");
const { randomBytes } = require("node:crypto");
delete process.env.ELECTRON_RUN_AS_NODE;
const id = randomBytes(16).toString("hex");
const dataRoot = path.join(tmpdir(), "what-if-check-" + id);
const profile = path.join(dataRoot, "What If");
const { productName } = require("./package.json");
const dev = process.argv.includes("--dev");
const live = process.env.WHAT_IF_LIVE_DESKTOP === "1";
const bin = dev
  ? require("electron")
  : process.platform === "darwin"
    ? path.resolve(
        "verification",
        process.arch === "arm64" ? "mac-arm64" : "mac",
        productName + ".app/Contents/MacOS/" + productName,
      )
    : path.resolve("verification/win-unpacked", productName + ".exe");
fs.mkdirSync(dataRoot);
for (const name of ["first", "second"]) {
  const child = spawnSync(bin, dev ? ["."] : [], {
    env: { ...process.env, WHAT_IF_DESKTOP_SMOKE: id },
    cwd: __dirname,
    windowsHide: true,
    timeout: live ? 180000 : 100000,
    encoding: "utf8",
  });
  const error = path.join(profile, "error.txt");
  const result = path.join(profile, name + ".json");
  if (child.error) throw child.error;
  if (fs.existsSync(error)) throw new Error(fs.readFileSync(error, "utf8"));
  if (child.status || !fs.existsSync(result))
    throw new Error("Launch failed " + child.status + " " + child.stderr);
  console.log(fs.readFileSync(result, "utf8"));
}
const screen = path.join(profile, "window.png");
if (fs.existsSync(screen)) {
  fs.mkdirSync("smoke-output", { recursive: true });
  fs.copyFileSync(
    screen,
    live ? "smoke-output/live-dashboard.png" : "smoke-output/window.png",
  );
  if (live)
    fs.copyFileSync(
      path.join(profile, "stream.json"),
      "smoke-output/stream.json",
    );
}
const resolved = fs.realpathSync(dataRoot);
if (
  path.dirname(resolved) === fs.realpathSync(tmpdir()) &&
  path.basename(resolved) === "what-if-check-" + id
) {
  fs.rmSync(resolved, { recursive: true, maxRetries: 5 });
}
