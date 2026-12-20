import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { join, resolve } from "node:path";

// Only the public apps in this release go into the export. Never copy the release folder.
const release = JSON.parse(await readFile(new URL("../release.json", import.meta.url), "utf8"));
const source = resolve(process.argv[2] || "../build/releases/v" + release.version);
const destination = join("out", "downloads", "v" + release.version);
const sums = [];
await stat("out/index.html");
await mkdir(destination, { recursive: true });
for (const { name, bytes, sha256 } of Object.values(release.files)) {
  const file = join(source, name);
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  if (hash.digest("hex") !== sha256 || (await stat(file)).size !== bytes) {
    throw new Error("Release verification failed for " + name);
  }
  await copyFile(file, join(destination, name));
  sums.push(sha256 + "  " + name);
}
await writeFile(join(destination, "SHA256SUMS.txt"), sums.join("\n") + "\n");
console.log("Verified and packaged " + sums.length + " downloads in " + destination);
