import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "vite";
import noticeFiles from "./notices.cjs";

// npm starts in site/. Use the app root for Tailwind's source scan.
process.chdir(resolve(import.meta.dirname, ".."));
const { output } = await build({
  root: resolve("platform/try"),
  publicDir: false,
  envDir: false,
  configFile: false,
  resolve: { alias: { "@": resolve("src") } },
  css: { postcss: resolve(".") },
  build: {
    write: false,
    license: true,
    target: ["chrome112", "safari16.4"],
    assetsInlineLimit: Number.MAX_SAFE_INTEGER,
    cssCodeSplit: false,
    rolldownOptions: {
      input: resolve("platform/try/main.tsx"),
      output: { codeSplitting: false },
      onwarn(warning, warn) {
        // The sample is client-only, like the offline app.
        if (warning.code !== "MODULE_LEVEL_DIRECTIVE") warn(warning);
      },
    },
  },
});

// A single document works from both a static host and file://. Keep the
// script policy pinned to this build even when opening a downloaded copy.
const js = output.find((item) => item.type === "chunk");
const css = output.find((item) => item.fileName.endsWith(".css"));
const licenses = output.find((item) => item.fileName.endsWith("license.md"));
if (!js || !css || !licenses || output.length !== 3 || js.imports.length) {
  throw new Error(
    "Expected a standalone sample with one script and one stylesheet.",
  );
}
const code = js.code
  .replace(/<\/script/gi, "<\\/script")
  .replace(/\r\n?/g, "\n");
const hash = createHash("sha256").update(code).digest("base64");
const icon = await readFile("site/public/brand/favicon.svg", "base64");
const notices = await Promise.all(
  noticeFiles.map((file) => readFile(file, "utf8")),
);
notices.push(licenses.source);
const text = notices.join("\n\n").replace(/\r\n?/g, "\n");
const html = (await readFile("platform/try/index.html", "utf8"))
  .replace("SCRIPT_HASH", hash)
  .replace("ICON_DATA", icon)
  .replace("THIRD_PARTY_NOTICES", () =>
    text.replaceAll("&", "&amp;").replaceAll("<", "&lt;"),
  )
  .replace("/* SAMPLE_STYLES */", () => css.source)
  .replace("/* SAMPLE_CODE */", () => code);

await mkdir("site/public/try", { recursive: true });
await mkdir("build", { recursive: true });
await writeFile("site/public/try/index.html", html);
await writeFile("site/public/try/notices.txt", text);
await writeFile("build/daykeel-try.html", html);
