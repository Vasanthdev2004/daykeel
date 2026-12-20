import { spawnSync } from "node:child_process";
import { readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { createRequire } from "node:module";
import { prepareOcr } from "./prepare-ocr.mjs";

await prepareOcr();
const require = createRequire(import.meta.url);
const run = spawnSync(
  process.execPath,
  [require.resolve("next/dist/bin/next"), "build"],
  {
    stdio: "inherit",
    env: { ...process.env, WHAT_IF_DESKTOP_BUILD: "1" },
  },
);
if (run.status !== 0) process.exit(run.status ?? 1);
// Next copies production environment files to the standalone directory.
const dir = ".next/standalone";
for (const name of await readdir(dir)) {
  if (/^\.env(?:\.|$)/.test(name)) await rm(join(dir, name));
}
