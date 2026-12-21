import { createHash } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";

// The submission folder also contains private drafts. Only these two reviewed cuts are public.
const films = {
  "Daykeel-One-Yen.mp4": "eaa6bbd7b4de1597b9c7062215135331d7913e0d789ce7446a20fb2ae0047760",
  "Daykeel-Live-OpenUI.mp4": "0cafc28196cb9f0f5bf8d42cd8a6bef919a3026ce56478342621d58d7107d358",
};

await stat("out/index.html");
await mkdir("out/films", { recursive: true });
for (const [file, digest] of Object.entries(films)) {
  const video = await readFile(join("../build/Daykeel-Submission", file));
  if (createHash("sha256").update(video).digest("hex") !== digest) {
    throw new Error("Film verification failed for " + file);
  }
  await writeFile(join("out/films", file.toLowerCase()), video);
  console.log("Verified and packaged " + file);
}
