import { test, expect } from "@playwright/test";
import { captureStreams } from "./capture-streams";
import { validate } from "../src/lib/layout-language";

// Two opt-in requests with the sample workspace and the existing local CLI login.
test("live dashboard composition and chart edit", async ({ page }, info) => {
  test.skip(
    process.env.WHAT_IF_LIVE_DASHBOARD !== "1",
    "Opt in to two Codex requests.",
  );
  test.setTimeout(220_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await expect(
    page.getByRole("button", { name: /^Choose provider and model/ }),
  ).toBeVisible();
  await page.route("**/api/generate", (route) =>
    route.request().postDataJSON().selection?.provider === "codex"
      ? route.continue()
      : route.abort(),
  );
  const captured = await captureStreams(page);
  let previous: string | undefined;
  for (const [index, question] of [
    "Build a dashboard with a row of closing balance, lowest balance and expenses. Put a spending by category donut and balance area chart next to each other. Include a period filter and a form for purchase price and invoice date.",
    "In that dashboard switch only the category donut to a treemap. Keep all other components and inputs the same.",
  ].entries()) {
    if (!index) {
      await button("Composer actions").click();
      await page.getByRole("menuitem", { name: "Compose dashboard" }).click();
      await page.getByLabel("Dashboard request").fill(question);
    } else await page.getByLabel("Ask a follow-up").fill(question);
    const response = page.waitForResponse(
      (r) => r.url().endsWith("/api/generate"),
      { timeout: 100000 },
    );
    await button(index ? "Ask" : "Generate dashboard").click();
    const res = await response;
    expect(res.status()).toBe(200);
    expect(res.request().postDataJSON().previous).toBe(previous);
    expect(res.request().postDataJSON().selection.provider).toBe("codex");
    const { chunks, previews, stream, firstMs, doneMs } =
      await captured.evaluate((items, i) => items[i], index);
    console.log({ chunks, previews, firstMs, doneMs });
    await info.attach("sample-layout-" + index, {
      body: stream,
      contentType: "text/plain",
    });
    expect(stream).toContain("[DONE]");
    const article = page.locator("article.finance");
    await expect(article).toHaveAttribute("data-layout-phase", "ready");
    await expect(
      article.locator(index ? "[data-chart=treemap]" : "[data-chart=donut]"),
    ).toBeVisible();
    await expect(article.locator("[data-chart=area]")).toBeVisible();
    await expect(article.locator("[data-metric=closing]")).toContainText(
      "$3,000",
    );
    await expect(article.getByRole("form")).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            JSON.parse(localStorage.getItem("what-if.demo.v1")!).Studio.tools[0]
              .lastPrompt,
        ),
      )
      .toBe(question);
    const code = (await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("what-if.demo.v1")!).Studio.tools[0]
          .code,
    )) as string;
    expect(validate(code)).toBe(code);
    previous = code;
    await page.screenshot({
      path: info.outputPath(index ? "live-edit.png" : "live-dashboard.png"),
      animations: "disabled",
    });
  }
  expect(errors).toEqual([]);
});
