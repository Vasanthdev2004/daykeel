// Next standalone can include .env even when outputFileTracingExcludes is set.
const fs = require("node:fs");
const path = require("node:path");
const noticeFiles = require("../scripts/notices.cjs");
const source = path.resolve(__dirname, "../.next");
const server = path.join(source, "standalone");
const stage = path.join(__dirname, "stage");
const web = path.resolve(__dirname, "..");
if (!fs.existsSync(path.join(server, "server.js"))) {
  throw new Error("Run npm run build:desktop at the repository root first.");
}
if (fs.existsSync(stage)) {
  if (fs.realpathSync(stage) !== stage || fs.lstatSync(stage).isSymbolicLink())
    throw new Error("The desktop staging folder must be inside desktop/.");
  fs.rmSync(stage, { recursive: true });
}
const exclude =
  /^(?:\.env.*|\.git|\.npmrc|.*\.(?:pem|key|p12|pfx|jks|binlog|map|ts|tsx))$/i;
function copy(from, to) {
  fs.cpSync(from, path.join(stage, to), {
    recursive: true,
    filter(src) {
      if (exclude.test(path.basename(src))) return false;
      if (fs.lstatSync(src).isSymbolicLink())
        throw new Error("Cannot ship a linked path " + src);
      return true;
    },
  });
}
for (const name of ["server.js", "package.json", "node_modules", ".next"])
  copy(path.join(server, name), name);
copy(path.join(source, "static"), ".next/static");
copy(path.join(web, "public"), "public");
copy(
  path.join(web, "node_modules/qrcode.react/LICENSE"),
  "notices/LICENSE.qrcode.react",
);
copy(
  path.join(__dirname, "node_modules/selfsigned/LICENSE"),
  "notices/LICENSE.selfsigned",
);
const qr = fs
  .readFileSync(
    path.join(web, "node_modules/qrcode.react/lib/index.js"),
    "utf8",
  )
  .match(
    /\/\*\*\s+\* @license QR Code generator[^]*?SPDX-License-Identifier: MIT\s+\*\//,
  )?.[0];
const terms = fs.readFileSync(
  path.join(web, "third-party/LICENSE.shell"),
  "utf8",
);
if (!qr || !terms.includes("Permission is hereby granted"))
  throw new Error("Check the QR Code generator notice before packaging.");
fs.writeFileSync(
  path.join(stage, "notices/LICENSE.qrcodegen"),
  qr + "\n\n" + terms.slice(terms.indexOf("Permission is hereby granted")),
);
for (const file of noticeFiles)
  copy(path.join(web, file), "notices/" + path.basename(file));
for (const name of [
  "server.js",
  ".next/BUILD_ID",
  ".next/server/app/api/desktop/route.js",
  "public/icons/icon-512.png",
])
  fs.accessSync(path.join(stage, name));
const manifest = JSON.parse(
  fs.readFileSync(path.join(stage, ".next/required-server-files.json"), "utf8"),
);
if (Object.keys(manifest.config.env || {}).length)
  throw new Error("Clear build-time environment values before packaging.");
// Next 16's beforeStartLog hook runs in its own listen callback. Wait for
// this private signal before sending a token to a TCP address, even on retry.
const entry = path.join(stage, "server.js");
const boot = fs.readFileSync(entry, "utf8");
const hook = "startServer({";
const start = fs.readFileSync(
  path.join(stage, "node_modules/next/dist/server/lib/start-server.js"),
  "utf8",
);
if (
  !start.includes("serverOptions.beforeStartLog") ||
  !boot.includes("allowRetry: false") ||
  boot.split(hook).length !== 2
)
  throw new Error(
    "The standalone server changed. Check desktop readiness before packaging.",
  );
fs.writeFileSync(
  entry,
  boot.replace(
    hook,
    hook +
      "\n  beforeStartLog({port}) { process.parentPort.postMessage({port}); },",
  ),
);
console.log("Prepared production workspace at desktop/stage.");
