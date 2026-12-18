// Android emulator QA only. Never packaged or connected to an actual profile.
import { build } from "vite";
import { join } from "node:path";
import { writeFile, mkdir } from "node:fs/promises";
import { companion } from "./companion.cjs";
const output = join(import.meta.dirname, "smoke-output");
await mkdir(output, { recursive: true });
await build({
  configFile: false,
  envFile: false,
  publicDir: false,
  logLevel: "error",
  build: {
    ssr: join(import.meta.dirname, "../src/lib/tools.ts"),
    outDir: output,
    emptyOutDir: false,
    rolldownOptions: { output: { entryFileNames: "sample.mjs" } },
  },
});
const { initial, serializeStore, parseStore } =
  await import("./smoke-output/sample.mjs");
const selection = { provider: "codex", model: "gpt-6.3-astra" };
const android = process.argv.includes("--emulator");
const mock = companion({
  interfaces: () => ["127.0.0.1"],
  aliases: android ? ["10.0.2.2"] : [],
  onStatus: (state) => {
    if (state.state === "pending") setTimeout(() => mock.approve(true), 500);
    if (state.state === "off") process.exitCode = 0;
  },
  onWrite: ({ id, store }) => {
    try {
      parseStore(store);
      mock.resolveWrite(id, true);
    } catch {
      mock.resolveWrite(id, false);
    }
  },
  forward: async (path) => {
    if (path === "/rates") return Response.json({ quotes: [] });
    const lines = [
      "root = Decision([verdict, chart])",
      'verdict = VerdictBanner("purchase")',
      'chart = CashTimeline("invoice")',
    ];
    const events = lines.map(
      (line) =>
        "data: " +
        JSON.stringify({ choices: [{ delta: { content: line + "\n" } }] }) +
        "\n\n",
    );
    return new Response(events.join("") + "data: [DONE]\n\n", {
      headers: { "Content-Type": "text/event-stream" },
    });
  },
});
mock.publish({ store: serializeStore(initial()), selection });
const host = await mock.start("127.0.0.1");
const link = android ? host.link.replace("127.0.0.1", "10.0.2.2") : host.link;
await writeFile(join(output, "fixture-link.txt"), link);
console.log(
  "Synthetic loopback fixture ready. Use desktop/smoke-output/fixture-link.txt within 3 minutes.",
);
setTimeout(() => mock.stop(), 10 * 60 * 1000).unref();
process.once("SIGINT", () => mock.stop());
