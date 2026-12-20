import { access, copyFile, readFile, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";

const local = (name) => new URL("../" + name, import.meta.url);
const config = JSON.parse(
  await readFile(local("capacitor.config.json"), "utf8"),
);
assert.deepEqual(config.server, {
  hostname: "localhost",
  androidScheme: "https",
  iosScheme: "capacitor",
  errorPath: "unavailable.html",
  cleartext: false,
});
assert.equal(config.android.allowMixedContent, false);
assert.equal(config.android.webContentsDebuggingEnabled, false);
assert.equal(config.ios.webContentsDebuggingEnabled, false);
assert.equal(config.loggingBehavior, "none");
assert.equal(config.webDir, "www");
const html = await readFile(local("www/index.html"), "utf8");
const references = Array.from(
  html.matchAll(/(?:src|href)="(\/assets\/[\w.-]+\.(?:js|css))"/g),
  ([, path]) => path,
);
for (const extension of [".js", ".css"]) {
  assert(
    references.some((path) => path.endsWith(extension)),
    "Build the web client from the repository root using npm run build:mobile.",
  );
}
for (const path of [
  ...references,
  "/sample-transactions.csv",
  "/offline/assets/worker.min.js",
  "/offline/assets/tesseract-core-lstm.wasm.js",
  "/offline/assets/eng.traineddata",
])
  await access(local("www" + path));
assert.match(html, /script-src 'self'/);
assert.match(html, /connect-src 'self'/);
await copyFile(local("unavailable.html"), local("www/unavailable.html"));

// Keep notices for the adapted UI, OpenUI packages and native runtime in both
// app bundles.
const notices = new Set();
notices.add(
  (await readFile(local("www/offline/ocr-notices.txt"), "utf8")).trim(),
);
for (const source of [
  "../LICENSE.shell",
  "../LICENSE.composer",
  "../LICENSE.interactions",
  "../LICENSE.summaries",
  "../public/qr-notices.txt",
  "../LICENSE.visuals",
  "../LICENSE.starter",
  ...["lang-core", "react-lang", "observability"].map(
    (name) => "../node_modules/@openuidev/" + name + "/LICENSE",
  ),
  "../node_modules/@fontsource-variable/inter/LICENSE",
  ...["android", "app", "core", "filesystem", "ios", "share"].map(
    (name) => "node_modules/@capacitor/" + name + "/LICENSE",
  ),
]) {
  notices.add((await readFile(local(source), "utf8")).trim());
}
await writeFile(local("www/notices.txt"), Array.from(notices).join("\n\n"));
