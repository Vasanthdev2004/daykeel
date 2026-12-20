import { build } from "vite";
import { resolve, join } from "node:path";
import { readdir, readFile, writeFile, copyFile } from "node:fs/promises";
import { prepareOcr } from "./prepare-ocr.mjs";
import noticeFiles from "./notices.cjs";

const native = process.argv[2] === "mobile";
const outDir = resolve(native ? "mobile/www" : "public/offline");
const root = resolve("platform");
const base = native ? "/" : "/offline/";
await build({
  root,
  base,
  publicDir: false,
  envDir: false,
  configFile: false,
  resolve: {
    alias: {
      "@": resolve("src"),
      "@runtime": resolve(native ? "mobile/client.ts" : "platform/offline.ts"),
    },
  },
  css: { postcss: resolve(".") },
  build: {
    outDir,
    emptyOutDir: true,
    target: ["chrome112", "safari16.4"],
    chunkSizeWarningLimit: 1900,
    rolldownOptions: {
      onwarn(warning, warn) {
        // This entry is entirely client-rendered. RSC directives are redundant.
        if (warning.code !== "MODULE_LEVEL_DIRECTIVE") warn(warning);
      },
    },
  },
});
await prepareOcr(native ? join(outDir, "offline") : outDir);
if (native) {
  await copyFile(
    "public/sample-transactions.csv",
    join(outDir, "sample-transactions.csv"),
  );
} else {
  const notices = await Promise.all(
    noticeFiles.map((file) => readFile(file, "utf8")),
  );
  await writeFile(join(outDir, "notices.txt"), notices.join("\n\n"));
  const files = await readdir(join(outDir, "assets"));
  await writeFile(
    join(outDir, "assets.json"),
    JSON.stringify(files.sort().map((name) => base + "assets/" + name)),
  );
}
