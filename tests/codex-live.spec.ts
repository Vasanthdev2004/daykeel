import { captureStreams } from "./capture-streams";
import { writeFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { validate } from "../src/lib/layout-language";
import type { Store } from "../src/lib/tools";

// This test spends real Codex usage. Never run it as part of the default suite.
const model = process.env.WHAT_IF_LIVE_CODEX_MODEL;
const full = process.env.WHAT_IF_LIVE_FULL === "1";
async function liveStudio(page: Page) {
  test.skip(
    !model,
    "Set WHAT_IF_LIVE_CODEX_MODEL to enable two live requests.",
  );
  test.setTimeout(full ? 540_000 : 220_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const calls: string[] = [];
  page.on("request", (req) => {
    if (req.url().endsWith("/api/generate")) calls.push(req.method());
  });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const select = async (name: string, value: string) => {
    await page.getByRole("combobox", { name, exact: true }).click();
    // Each model option shows its name above the exact ID.
    await page.getByRole("option", { name: value }).click();
  };
  await page.goto("/");
  await page
    .getByRole("button", { name: /^Choose provider and model · .+/ })
    .click();
  await button("Manage providers").click();
  await expect(
    page.getByRole("combobox", { name: "Provider", exact: true }),
  ).toContainText("ChatGPT · Codex");
  await expect(page.getByText("Signed in", { exact: true })).toBeVisible({
    timeout: 15000,
  });
  if (model !== "gpt-6.3-astra") {
    await select("Model", model!);
    await button("Use model").click();
    await expect(
      page.getByText(/Using ChatGPT · Codex for new questions/),
    ).toBeVisible({ timeout: 15000 });
  }
  await page.keyboard.press("Escape");
  // The trigger shows the model's name. Its tooltip keeps the exact ID.
  await expect(
    page.getByRole("button", { name: /^Choose provider and model · .+/ }),
  ).toHaveAttribute("title", new RegExp(model!.replaceAll(".", "\\.")));

  const streams = await captureStreams(page);
  const committed = () =>
    page.evaluate(() => {
      const snapshot: Store = JSON.parse(
        localStorage.getItem("what-if.demo.v1")!,
      );
      const { active, tools } = snapshot.Studio;
      const decision = tools.find((d) => d.id === active)!;
      return {
        code: decision.code,
        generated: decision.generated,
        lastPrompt: decision.lastPrompt,
      };
    });

  let verified = 0;
  let incrementalEdits = 0;
  let previewed = 0;
  async function ask(question: string, previous?: string, suggestion = false) {
    if (!suggestion) await page.getByLabel("Ask a follow-up").fill(question);
    const started = Date.now();
    const pending = page.waitForResponse(
      (r) => r.url().endsWith("/api/generate"),
      { timeout: 100_000 },
    );
    await button(suggestion ? question : "Ask").click();
    const response = await pending;
    const data = response.request().postDataJSON();
    expect(data.selection).toEqual({ provider: "codex", model });
    expect(data.previous).toBe(previous);
    expect(data.question).toBe(question);
    console.log(question, response.status(), Date.now() - started, "ms");
    expect(response.status()).toBe(200);
    expect(Object.keys(data).sort()).toEqual(
      previous
        ? ["dates", "previous", "question", "selection"]
        : ["dates", "question", "selection"],
    );
    expect(Object.keys(data.dates).sort()).toEqual([
      "invoice",
      "locked",
      "purchase",
    ]);
    const { stream, chunks, previews, firstMs, doneMs } =
      await streams.evaluate((list, index) => list[index], verified);
    console.log("Live stream", { chunks, previews, firstMs, doneMs });
    expect(stream).toContain("data: [DONE]");
    expect(stream.split("data: {").length - 1).toBeGreaterThan(1);
    if (previews.length) previewed++;
    await expect(page.locator("h1")).toHaveText(question);
    await expect
      .poll(committed)
      .toMatchObject({ generated: true, lastPrompt: question });
    const code = (await committed()).code;
    const program = verifyStream(stream, code, previous);
    // Save only the validated assignment text and render timing. No account,
    // request headers, prompts, cookies, or provider metadata are captured.
    const evidence = test.info().outputPath("layout-" + verified + ".json");
    await writeFile(
      evidence,
      JSON.stringify(
        {
          model,
          previous,
          program,
          rendered: code,
          chunks,
          previews,
          firstMs,
          doneMs,
        },
        null,
        2,
      ),
    );
    await test.info().attach("layout-" + verified, {
      path: evidence,
      contentType: "application/json",
    });
    verified++;
    await expect(
      page.locator(".timeline .decision-area-chart-area-line"),
    ).toHaveCount(1);
    return code;
  }

  function verifyStream(stream: string, expected: string, previous?: string) {
    expect(stream).toContain("data: [DONE]");
    const program = stream
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data: {"))
      .map((line) => JSON.parse(line.slice(6)).choices[0].delta.content)
      .join("");
    console.log(model, previous ? "Edit" : "Initial layout", program);
    expect(validate(program, previous)).toEqual(expected);
    if (previous && validate(program) === null) incrementalEdits++;
    return program;
  }

  const verdict = page.locator(".verdict");
  const draft = page.locator(".draft");
  const capture = (name: string) =>
    page.screenshot({ path: "test-results/live-" + name + ".png" });
  const checkCalls = (count: number) => {
    expect(verified).toBe(count);
    expect(calls).toEqual(Array(count).fill("POST"));
    expect(errors).toEqual([]);
    if (count > 1) {
      expect(incrementalEdits).toBeGreaterThan(0);
      expect(previewed).toBeGreaterThan(0);
    }
  };
  return { ask, button, capture, checkCalls, committed, verdict, draft };
}

test("live counteroffer keeps the payment terms through a renewal", async ({
  page,
}) => {
  test.skip(
    process.env.WHAT_IF_LIVE_COUNTER !== "1",
    "Opt in to the counteroffer requests.",
  );
  const { ask, button, capture, checkCalls, verdict, draft } =
    await liveStudio(page);
  const start = await ask(
    "My client pays on March 19. Keep the camera date and show me an invoice split and a draft.",
  );
  expect(start).toContain('SplitEditor("invoice")');
  await button("Try €1,000 split").click();
  await expect(draft).toContainText("€1,000 by March 11");
  const linked = await ask(
    "They can only do €900. I can change cameras. What’s my budget?",
    start,
  );
  expect(linked).toContain('Counteroffer("purchase")');
  await expect(page.getByLabel("Purchase day")).toBeDisabled();
  await expect(verdict).toContainText("$690");
  await capture("counteroffer");
  await button("Use ¥163,500").click();
  await expect(draft).toContainText("€900 by March 11 and €2,100 on March 19");
  await button("Try ¥1 more").click();
  await expect(verdict).toContainText("$799.99");
  await button("Undo ¥1").click();
  await button("Pin decision").click();
  await button("Add bill").click();
  await button("Confirm renewal").click();
  await expect(page.locator(".notice")).toContainText("$580");
  await expect(draft).toHaveCount(0);
  await capture("counteroffer-review");
  await button("Review and use ¥130,500").click();
  await expect(verdict).toContainText("$800");
  await expect(draft).toContainText("€900 by March 11 and €2,100 on March 19");
  await capture("counteroffer-revised");
  checkCalls(2);
});

test("signed-in Codex generates and edits a live decision", async ({
  page,
}) => {
  const { ask, button, capture, checkCalls, committed, verdict, draft } =
    await liveStudio(page);
  let initial: string | undefined;
  if (full) {
    initial = await ask(
      "Can I buy the ¥180,000 camera on March 8 and always keep $800?",
    );
    await expect(verdict).toContainText("$3,000");
    await expect(page.getByLabel("Purchase day")).toBeEnabled();
    await capture("initial");
    const slider = page.getByRole("slider", { name: "Invoice date" });
    const chip = (await slider.boundingBox())!,
      track = (await page.locator(".track").boundingBox())!;
    await page.mouse.move(chip.x + 40, chip.y + 12);
    await page.mouse.down();
    await page.mouse.move(chip.x + 40 + (14 * track.width) / 30, chip.y + 12, {
      steps: 20,
    });
    await page.mouse.up();
    await expect(slider).toHaveAttribute("aria-valuenow", "19");
    await expect(verdict).toContainText("$300 short of rent");
    await expect(verdict).toContainText("$1,100");
    await expect(page.locator(".final")).toContainText("$3,000");
    await button("Compare").click();
    await expect(page.locator(".compare")).toContainText("−$300");
    await capture("late");
    await button("Assumptions").click();
    checkCalls(1);
  }
  const original = await ask(
    full
      ? "Rent can’t move. Options?"
      : "The client pays the invoice late on March 19. Compare my options.",
    initial,
    full,
  );
  expect(original).toContain('OptionsCompare("rent")');
  await expect(page.getByText("Move the purchase to March 22")).toBeVisible();
  await expect(page.locator(".verdict")).toContainText("−$300");
  await page.screenshot({ path: "test-results/live-options.png" });
  if (full) {
    const priced = await ask("How much can I spend?", original, true);
    expect(priced).toContain('PriceControl("purchase")');
    await expect(page.locator(".tool")).toContainText("¥15,000");
    await button("Use limit").click();
    await expect(verdict).toContainText("$800");
    await capture("price");
    await button("Try ¥1 more").click();
    await expect(verdict).toContainText("$799.99");
    for (let i = 0; i < 3; i++) await button("Undo").click();
    await expect.poll(committed).toMatchObject({ code: original });
    await expect(verdict).toContainText("−$300");
    checkCalls(3);
  }
  const edited = await ask(
    full
      ? "Keep the camera date"
      : "Keep the camera date. Show an invoice split and a draft request.",
    original,
    full,
  );
  expect(edited).toContain('SplitEditor("invoice")');
  expect(edited).toContain('DraftCard("invoice")');
  expect(edited).not.toContain("OptionsCompare");
  await expect(page.getByText("Move the purchase to March 22")).toHaveCount(0);
  await expect(page.getByLabel("Purchase day")).toBeDisabled();
  await page.screenshot({ path: "test-results/live-editor.png" });
  await button("Try €1,000 split").click();
  await expect(page.locator(".draft")).toContainText(
    "€1,000 by March 11 and €2,000 on March 19",
  );
  await expect(page.locator(".verdict")).toContainText("$800");
  await page.screenshot({ path: "test-results/live-split.png" });
  if (full) {
    const proof = await ask("Why this amount?", (await committed()).code, true);
    expect(proof).toContain('ProofTrace("invoice")');
    await expect(page.getByText("Minimum verified")).toBeVisible();
    await expect(page.getByText(/One cent less/).first()).toContainText(
      "€999.99",
    );
    await capture("proof");
  }
  await button("Try one cent less").click();
  await expect(page.locator(".verdict")).toContainText("$799.99");
  if (full) {
    await button("Try €1,000 split").click();
    await button("Pin decision").click();
    const switchSpace = async (name: string) => {
      await page
        .getByRole("button", { name: /^(Studio|Household) Workspace$/ })
        .click();
      await page.getByRole("menuitemradio", { name, exact: true }).click();
    };
    await switchSpace("Household");
    await expect(page.locator("h1")).toContainText("laptop");
    await switchSpace("Studio");
    await page.reload();
    await expect(button("Unpin decision")).toBeVisible();
    await expect(draft).toContainText("€2,000 on March 19");
    await button("Add bill").click();
    await button("Confirm renewal").click();
    await expect(page.locator(".notice")).toContainText("$220 below");
    await expect(verdict).toContainText("$580");
    await expect(draft).toHaveCount(0);
    await capture("renewal");
    await button("Review €1,200 proposal").click();
    await expect(draft).toContainText(
      "€1,200 by March 11 and €1,800 on March 19",
    );
    await expect(draft).not.toContainText(/balance|rent|reserve|\$/i);
    await expect(verdict).toContainText("$800");
    await expect(page.locator(".final")).toContainText("$2,780");
    await capture("revised");
    await switchSpace("Household");
    await expect(page.getByLabel("Remove renewal")).toHaveCount(0);
  }
  checkCalls(full ? 5 : 2);
});

test("signed-in Codex handles a combined invoice date, purchase lock and split", async ({
  page,
}) => {
  test.skip(
    !full || !model,
    "Opt into the full March flow to send the combined question.",
  );
  const { ask, button, capture, checkCalls, verdict, draft } =
    await liveStudio(page);
  const code = await ask(
    "The client pays on March 19. Keep the camera date and show the split and draft.",
  );
  expect(code).toContain('SplitEditor("invoice")');
  expect(code).toContain('DraftCard("invoice")');
  await expect(page.getByLabel("Purchase day")).toBeDisabled();
  await expect(
    page.getByRole("slider", { name: "Invoice date" }),
  ).toHaveAttribute("aria-valuenow", "19");
  await expect(verdict).toContainText("−$300");
  await button("Try €1,000 split").click();
  await expect(verdict).toContainText("$800");
  await expect(draft).toContainText(
    "€1,000 by March 11 and €2,000 on March 19",
  );
  await capture("combined");
  checkCalls(1);
});
