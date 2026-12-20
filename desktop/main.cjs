/* Adapted from T3 Tools Inc. apps/desktop/src/window/{DesktopWindow,
 * RemoteRequestHeaders}.ts @ 0cf50e1. MIT, see ../third-party/LICENSE.shell. */
const {
  app,
  BrowserWindow,
  dialog,
  shell,
  utilityProcess,
} = require("electron");
const { randomBytes, randomInt } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { homedir, tmpdir } = require("node:os");
const { createServer } = require("node:net");
// Plain Node, as in guard.test.cjs, loads only the permission policy below.
if (process.type !== "browser") return void (module.exports = { permitted });

// The public build only loads the integrity-checked archive, which omits check.cjs.
const smoke =
  (!app.isPackaged || fs.existsSync(path.join(__dirname, "check.cjs"))) &&
  process.env.WHAT_IF_DESKTOP_SMOKE;
const checking = /^[a-f0-9]{32}$/.test(smoke || "");
const pairedCheck =
  checking && !app.isPackaged && process.env.WHAT_IF_EMULATOR === "1";
// Keep the original profile, including Chromium storage and the saved origin.
// Set both paths before the instance lock so older builds share that lock.
const dataRoot = checking
  ? path.join(tmpdir(), "what-if-check-" + smoke)
  : app.getPath("appData");
const profile = path.join(dataRoot, "What If");
fs.mkdirSync(profile, { recursive: true, mode: 0o700 });
app.setPath("userData", profile);
app.setPath("sessionData", profile);
const portFile = path.join(profile, "loopback-port");
const root = app.isPackaged
  ? path.join(process.resourcesPath, "web")
  : path.join(__dirname, "stage");
const token = randomBytes(32).toString("hex");
const host = "127.0.0.1";
const launchHeader = "x-what-if-launch";
let window;
let service;
let phone;
let quitting = false;
let origin;
for (const flag of [
  "remote-debugging-port",
  "remote-debugging-pipe",
  "remote-allow-origins",
])
  app.commandLine.removeSwitch(flag);

function stop() {
  quitting = true;
  phone?.stop();
  service?.kill();
}

function fail(error) {
  if (quitting) return;
  stop();
  const reason =
    error instanceof Error
      ? error.message
      : "Couldn’t start the local workspace.";
  if (checking) {
    fs.writeFileSync(
      path.join(profile, "error.txt"),
      reason.replaceAll(token, "[hidden]"),
    );
  } else {
    dialog.showErrorBox("Daykeel could not open", reason);
  }
  app.exit(1);
}

async function startServer() {
  // Switching ports silently would hide the user's localStorage.
  const known = fs.existsSync(portFile);
  const port = known
    ? Number(fs.readFileSync(portFile, "utf8"))
    : randomInt(24000, 45000);
  if (!Number.isInteger(port) || port < 24000 || port >= 45000)
    throw new Error("Check the loopback-port file in the Daykeel profile.");
  origin = "http://" + host + ":" + port;
  const busy =
    "Local port " +
    port +
    " is busy. Close the conflicting app and try again. Your saved decisions are unchanged.";
  // A utility process can exit before its stderr arrives. Diagnose a stale
  // address here. The private listen event below remains the authority.
  await new Promise((resolve, reject) => {
    const probe = createServer((socket) => socket.destroy());
    probe.once("error", (err) =>
      reject(err.code === "EADDRINUSE" ? new Error(busy) : err),
    );
    probe.listen({ host, port, exclusive: true }, () => probe.close(resolve));
  });
  const env = { ...process.env };
  for (const name of Object.keys(env)) {
    if (/^(?:ELECTRON_|NODE_OPTIONS|NODE_PATH|__NEXT_|WHAT_IF_)/i.test(name))
      delete env[name];
  }
  if (process.platform === "darwin") {
    env.PATH = [
      env.PATH,
      "/opt/homebrew/bin",
      "/usr/local/bin",
      path.join(homedir(), ".local/bin"),
      path.join(homedir(), ".opencode/bin"),
    ]
      .filter(Boolean)
      .join(path.delimiter);
  }
  service = utilityProcess.fork(path.join(root, "server.js"), [], {
    cwd: root,
    serviceName: "Daykeel local workspace",
    stdio: "pipe",
    env: {
      ...env,
      HOSTNAME: host,
      PORT: String(port),
      NODE_ENV: "production",
      NEXT_TELEMETRY_DISABLED: "1",
      WHAT_IF_DATA_DIR: profile,
      WHAT_IF_LAUNCH_TOKEN: token,
    },
  });
  let inUse = false;
  service.stdout.resume();
  service.stderr.on("data", (chunk) => {
    if (chunk.includes("EADDRINUSE")) inUse = true;
  });
  service.on("exit", () => {
    service = null;
    fail(
      new Error(
        inUse
          ? busy
          : "The local workspace stopped unexpectedly. Reopen Daykeel to try again.",
      ),
    );
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("The local workspace took too long to start.")),
      30000,
    );
    service.once("message", (message) => {
      clearTimeout(timer);
      if (message?.port === port) resolve();
      else reject(new Error("Unexpected local address."));
    });
  });
  const response = await fetch(origin + "/api/desktop", {
    headers: { [launchHeader]: token },
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  if (response.status !== 204)
    throw new Error("Could not verify the local workspace.");
  if (!known)
    fs.writeFileSync(portFile, String(port), { flag: "wx", mode: 0o600 });
}

const links = new Set([
  "https://developers.openai.com/codex/cli/",
  "https://code.claude.com/docs/en/setup",
  "https://opencode.ai/docs/",
]);
function localPage(href, home = origin) {
  const url = URL.parse(href);
  return (
    url?.protocol === "http:" &&
    url.origin === home &&
    !url.username &&
    !url.password
  );
}
// Voice input may record the microphone, never the camera, and only for the
// workspace page. Requests and checks share this decision.
function permitted(permission, contents, details, home) {
  if (permission === "clipboard-sanitized-write") return true;
  if (permission !== "media") return false;
  const media = details.mediaTypes ?? [details.mediaType];
  return (
    media.length > 0 &&
    media.every((type) => type === "audio") &&
    [contents?.getURL(), details.requestingUrl, details.securityOrigin].every(
      (href) => localPage(href, home),
    )
  );
}
function showWindow() {
  window = new BrowserWindow({
    width: 1440,
    height: 930,
    minWidth: 800,
    minHeight: 580,
    title: "Daykeel",
    autoHideMenuBar: true,
    show: false,
    backgroundColor: "#000000",
    icon: path.join(root, "public/icons/icon-512.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
      devTools: false,
      webSecurity: true,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });
  const contents = window.webContents;
  const options = pairedCheck
    ? require("./pairing-desktop.cjs")(contents)
    : undefined;
  phone = require("./pairing-bridge.cjs")(contents, origin, token, options);
  const session = contents.session;
  session.setPermissionRequestHandler((source, permission, reply, details) =>
    reply(permitted(permission, source, details, origin)),
  );
  // A permission query omits securityOrigin. Use the requesting frame's origin.
  session.setPermissionCheckHandler((source, permission, requester, details) =>
    permitted(
      permission,
      source,
      { securityOrigin: requester, ...details },
      origin,
    ),
  );
  session.webRequest.onBeforeSendHeaders((details, reply) => {
    if (!localPage(details.url) || !service || quitting)
      return reply({ cancel: true });
    const requestHeaders = details.requestHeaders;
    requestHeaders[launchHeader] = token;
    reply({ requestHeaders });
  });
  contents.on("will-attach-webview", (event) => event.preventDefault());
  for (const event of ["will-navigate", "will-redirect"])
    contents.on(event, (e, url) => {
      if (!localPage(url)) e.preventDefault();
    });
  contents.setWindowOpenHandler(({ url }) => {
    // Authentication and the three CLI help links open in the OS browser.
    const target = URL.parse(url);
    if (
      !checking &&
      target?.protocol === "https:" &&
      !target.username &&
      !target.password &&
      (target.origin === "https://auth.openai.com" || links.has(target.href))
    )
      void shell.openExternal(target.href).catch(() => {});
    return { action: "deny" };
  });
  window.once("ready-to-show", () => {
    if (!checking) {
      contents.backgroundThrottling = true;
      window.show();
    }
  });
  window.on("closed", () => {
    window = null;
  });
  return window.loadURL(origin + "/");
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.on("before-quit", stop);
  app.on("window-all-closed", () => app.quit());
  app
    .whenReady()
    .then(async () => {
      await startServer();
      await showWindow();
      if (checking && !pairedCheck) {
        await require("./check.cjs")(window.webContents, origin, profile);
        app.quit();
      }
    })
    .catch(fail);
}
