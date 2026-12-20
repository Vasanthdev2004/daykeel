import { expect, test, type Page } from "@playwright/test";
import { layout } from "../src/lib/layout-language";

// A controlled response lets assertions hold a stream open at any boundary,
// including the interval between the last valid assignment and [DONE].
async function open(page: Page) {
  await page.route("**/api/generate", (route) => route.abort());
  await page.goto("/");
  const article = page.locator("article.finance");
  await expect(article).toHaveAttribute("data-layout-phase", "ready");
  const state = () =>
    page.evaluate(() => localStorage.getItem("what-if.demo.v1"));
  await expect.poll(state).toBeTruthy();
  const control = await page.evaluateHandle(() => {
    const fetch = window.fetch.bind(window);
    let out: ReadableStreamDefaultController<Uint8Array>;
    let count = 0,
      aborted = 0;
    window.fetch = async (...args) => {
      if (args[0] !== "/api/generate") return fetch(...args);
      count++;
      args[1]?.signal?.addEventListener(
        "abort",
        () => {
          aborted++;
        },
        { once: true },
      );
      return new Response(
        new ReadableStream<Uint8Array>({
          start(c) {
            out = c;
          },
        }),
        { headers: { "Content-Type": "text/event-stream" } },
      );
    };
    return {
      calls: () => count,
      aborted: () => aborted,
      push(data: string | null) {
        if (data === null) {
          out.close();
          return;
        }
        out.enqueue(new TextEncoder().encode(data));
      },
    };
  });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const raw = (data: string | null) =>
    control.evaluate((c, d) => c.push(d), data);
  const content = (text: string) =>
    raw(
      "data: " +
        JSON.stringify({ choices: [{ delta: { content: text } }] }) +
        "\n\n",
    );
  const finish = () => raw("data: [DONE]\n\n");
  const start = async (prompt = "Client pays 2 weeks late") => {
    await page.getByLabel("Ask a follow-up").fill(prompt);
    await button("Ask").click();
    await expect(article).toHaveAttribute("data-layout-phase", "waiting");
  };
  return { state, article, control, start, button, raw, content, finish };
}

test("progressive dashboard reveals bound children and rolls back a bad nested edit", async ({
  page,
}) => {
  const { state, article, start, content, finish, button } = await open(page);
  const initial = await state();
  const head =
    'root = Decision([verdict, board])\nverdict = VerdictBanner("purchase")\nboard = Dashboard([a, b])\na = Row([low, end])\nlow = Metric("lowest")\n';
  await start("Create a dashboard");
  await content(head);
  const source = article.locator("[data-plan-layout]");
  await expect(source).toContainText("1 metric");
  await expect(article.locator("[data-metric=lowest]")).toContainText("$2,500");
  await expect(article.locator("[data-metric=closing]")).toHaveCount(0);
  await expect(article).toHaveAttribute("inert", "");
  await content('end = Metric("closing")\nb = Chart("categories", "don');
  await expect(article.locator("[data-metric=closing]")).toContainText(
    "$3,000",
  );
  await expect(article.locator("[data-chart]")).toHaveCount(0);
  await expect(source).toContainText("2 metrics");
  await expect(source).not.toContainText("chart");
  await content('ut")');
  await expect(source).toContainText("2 metrics · 1 chart");
  await expect(article.locator("[data-chart=donut]")).toBeVisible();
  expect(await state()).toBe(initial);
  await finish();
  await expect(article).toHaveAttribute("data-layout-phase", "ready");
  await expect(button("View layout")).toHaveCount(1);
  await expect.poll(state).not.toBe(initial);
  const saved = await state();
  await start("Switch the donut to a bar");
  await content('b = Chart("categories", "bar")');
  await expect(article.locator("[data-chart=bar]")).toBeVisible();
  await content('\nhidden = Action("transfer")');
  await finish();
  await expect(article.locator("[data-chart=donut]")).toBeVisible();
  await expect(article).toHaveAttribute("data-layout-phase", "ready");
  expect(await state()).toBe(saved);
  await start("Add a scenario form");
  await content('board = Dashboard([a, b, entry])\nentry = Form(["price"])');
  await expect(article.locator("form")).toHaveCount(1);
  await button("Stop generation").click();
  await expect(article.locator("form")).toHaveCount(0);
  expect(await state()).toBe(saved);
});

test("a phone shows only resolved OpenUI controls, with the inspected program matching the committed plan", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 360, height: 780 });
  const { article, start, content, finish, button, control } = await open(page);
  const source = article.locator("[data-plan-layout]");
  await expect(source).toHaveCount(0);
  await start();
  const [root, verdict, options, chart] = layout("options").split("\n");
  await content([root, verdict, options.slice(0, -3)].join("\n"));
  await expect(source).toHaveAttribute("data-plan-layout", "streaming");
  await expect(source).toContainText("Building with OpenUI");
  await expect(source).toContainText("Verdict");
  await expect(source).not.toContainText("Options");
  await content(options.slice(-3) + "\n" + chart);
  await expect(source).toContainText("Verdict · Options · Timeline");
  await expect(source.locator("button")).toHaveCount(0);
  await finish();
  await expect(source).toContainText("OpenUI · Local calculations");
  await expect(button("View layout")).toBeInViewport();
  await page.screenshot({
    path: info.outputPath("phone-layout.png"),
    animations: "disabled",
  });
  await button("View layout").click();
  const dialog = page.getByRole("dialog", { name: "Layout program" });
  await expect(dialog).toContainText("calculates the amounts on your device");
  await expect(dialog.locator("pre")).toHaveText(layout("options"));
  await expect(dialog).toBeVisible();
  await page.screenshot({
    path: info.outputPath("phone-program.png"),
    animations: "disabled",
  });
  await page.keyboard.press("Escape");
  await start("Keep the camera date");
  await content(
    'root = Decision([verdict, split, chart])\nsplit = SplitEditor("invoice")',
  );
  await expect(source).toContainText("Verdict · Split · Timeline");
  await button("Stop generation").click();
  await expect(source).toContainText("Verdict · Options · Timeline");
  await button("View layout").click();
  await expect(dialog.locator("pre")).toHaveText(layout("options"));
  expect(await control.evaluate((c) => c.calls())).toBe(2);
});

test("The renderer previews real blocks in order and commits only on DONE, including a follow-up edit", async ({
  page,
}) => {
  const { state, article, button, start, control, content, finish } =
    await open(page);
  const initial = await state();
  await start();
  const [root, verdict, options, chart] = layout("options").split("\n");
  await content(root + "\n" + verdict.slice(0, -2));
  await expect(page.locator('[data-stream-phase="receiving"]')).toHaveAttribute(
    "data-stream-blocks",
    "0",
  );
  await expect(article.locator("h1")).toContainText("camera");
  await content(verdict.slice(-2) + "\n");
  await expect(article).toHaveAttribute("data-ready-blocks", "1");
  await expect(article.locator(".verdict")).toContainText("−$300");
  await expect(
    page.locator('.inspector [aria-label="Invoice day"]'),
  ).toContainText("Mar 19");
  await expect(page.locator(".inspector")).toHaveAttribute("inert", "");
  await expect(article.locator("[data-slot=skeleton]").first()).toBeVisible();
  await expect(article.locator(".timeline")).toHaveCount(0);
  await content(options + "\n");
  await expect(
    article.getByText("Move the purchase to March 22"),
  ).toBeVisible();
  await expect(article).toHaveAttribute("inert", "");
  await page.screenshot({ path: "test-results/stream-sections.png" });
  await page.keyboard.press("1");
  await content(chart);
  await expect(article.locator(".timeline")).toBeVisible();
  await expect(article).toHaveAttribute("data-ready-blocks", "3");
  expect(await state()).toBe(initial);
  await finish();
  await expect(article).toHaveAttribute("data-layout-phase", "ready");
  await expect(article).not.toHaveAttribute("inert", "");
  await expect.poll(state).not.toBe(initial);
  const stable = await state();
  await start("Keep the camera date");
  await content("root = Decision([verdict, split, draft, chart])\n");
  await expect(article).toHaveAttribute("data-ready-blocks", "2");
  await expect(article.getByText("Move the purchase to March 22")).toHaveCount(
    0,
  );
  await expect(article.locator(".timeline")).toBeVisible();
  await content('split = SplitEditor("invoice")\n');
  await expect(
    article.getByText("Split the invoice", { exact: true }),
  ).toBeVisible();
  expect(await state()).toBe(stable);
  await content('draft = DraftCard("invoice")');
  await finish();
  await expect(article).toHaveAttribute("data-layout-phase", "ready");
  await expect(page.getByLabel("Purchase day")).toBeDisabled();
  await button("Try €1,000 split").click();
  await expect(article.locator(".draft")).toContainText("€2,000 on March 19");
  expect(await control.evaluate((c) => c.calls())).toBe(2);
});

test("Stop and a decision switch discard partial previews and abort work", async ({
  page,
}) => {
  const { state, article, start, control, button, content } = await open(page);
  const saved = await state();
  await start();
  await content(layout("options"));
  await expect(article).toHaveAttribute("data-layout-phase", "streaming");
  await button("Stop generation").click();
  await expect(article).toHaveAttribute("data-layout-phase", "ready");
  await expect(article.locator(".verdict")).toContainText("On track");
  await expect(page.getByLabel("Invoice day")).toContainText("Mar 5");
  expect(await state()).toEqual(saved);
  await page.getByLabel("Ask a follow-up").press("Enter");
  await expect(article).toHaveAttribute("data-layout-phase", "waiting");
  await content(layout("options"));
  await expect(article).toHaveAttribute("data-layout-phase", "streaming");
  await page.getByRole("button", { name: /^Switch decision · .+/ }).click();
  await page.getByRole("menuitemradio", { name: "Spending limit" }).click();
  await expect(article).toHaveAttribute("data-layout-phase", "ready");
  await expect(
    article.getByText("Spending limit", { exact: true }),
  ).toBeVisible();
  expect(await control.evaluate((c) => c.aborted())).toBe(2);
});

test("a truncated, rejected or corrupted stream restores the previous screen on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { state, article, start, raw, button, content } = await open(page);
  const saved = await state();
  for (const tail of [
    null,
    'data: {"error":{"status":422}}\n\n',
    'data: {"choices":[{"delta":{"content":"\\nextra = Invented(500)"}}]}\n\ndata: [DONE]\n\n',
  ]) {
    await start();
    await content(layout("options"));
    await expect(article).toHaveAttribute("data-layout-phase", "streaming");
    await expect(article.locator(".verdict")).toContainText("−$300");
    await expect(article).toHaveAttribute("inert", "");
    await page.screenshot({ path: "test-results/stream-mobile.png" });
    await raw(tail);
    await expect(button("Retry")).toBeVisible();
    await expect(article.locator(".verdict")).toContainText("On track");
    await expect(article.locator("h1")).toContainText("camera");
    await expect(article).toHaveAttribute("data-layout-phase", "ready");
    expect(await state()).toEqual(saved);
    await button("Dismiss message").click();
  }
});
