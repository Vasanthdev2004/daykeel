import { expect, test } from "@playwright/test";

test.use({ hasTouch: true });

for (const width of [320, 390]) {
  test(`phone composer keeps its controls and sharing details accessible at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 810 });
    await page.goto("/");
    const composer = page.locator('[data-slot="composer-shell"]');
    const context = composer.locator('[data-slot="composer-context-strip"]');
    const sharing = composer.getByRole("button", { name: "What gets sent" });
    const details = page.getByRole("dialog", { name: "What gets sent" });
    const field = composer.getByLabel("Ask a follow-up");
    const suggestions = composer.getByRole("group", {
      name: "Suggested questions",
    });
    await expect(field).toBeVisible();
    await expect(composer.locator("form")).toHaveAttribute(
      "data-compact",
      "true",
    );
    await page.evaluate(() => document.fonts.ready);
    await expect(context).toBeHidden();
    await expect(suggestions).toBeHidden();
    expect((await composer.boundingBox())!.height).toBeLessThanOrEqual(60);
    expect((await field.boundingBox())!.width).toBeGreaterThan(width - 190);
    for (const name of [
      "Composer actions",
      "Choose provider and model",
      "Start voice input",
    ]) {
      await expect(composer.getByRole("button", { name })).toBeInViewport({
        ratio: 1,
      });
    }
    await page.screenshot({ path: info.outputPath("idle.png") });
    await field.tap();
    await expect(field).toBeFocused();
    await expect(suggestions).toBeVisible();
    for (const name of ["Edit assumptions", "Switch decision"]) {
      await expect(context.getByRole("button", { name })).toBeInViewport({
        ratio: 1,
      });
    }
    await expect(sharing).toBeInViewport({ ratio: 1 });
    expect(
      await context.evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
    await page.screenshot({ path: info.outputPath("plan.png") });
    await sharing.tap();
    await expect(details).toContainText("purchase and invoice dates");
    await expect(details).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("Escape");
    await expect(details).toBeHidden();
    await expect(sharing).toBeFocused();
    await field.fill("Change the date");
    await field.blur();
    await expect(sharing).toBeVisible();
    await expect(field).toHaveValue("Change the date");
    await field.fill("");
    await field.blur();
    await expect(context).toBeHidden();
    await page.locator('[data-mobile-tab="ask"]').tap();
    await expect(page.locator('[data-mobile-tab="ask"]')).toHaveAttribute(
      "aria-current",
      "page",
    );
    const ask = composer.getByLabel("Message Daykeel");
    await expect(ask).toBeVisible();
    await expect(ask).not.toBeFocused();
    await expect(context).toBeHidden();
    expect((await composer.boundingBox())!.height).toBeLessThanOrEqual(60);
    await ask.tap();
    await expect(ask).toBeFocused();
    await expect(sharing).toBeInViewport({ ratio: 1 });
    expect(
      await context.evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
    await page.screenshot({ path: info.outputPath("ask.png") });
    await sharing.tap();
    await expect(details).toContainText("six recent exchanges");
    await expect(details).toBeInViewport({ ratio: 1 });
    await expect(details).toHaveCSS("opacity", "1");
    await page.screenshot({ path: info.outputPath("details.png") });
  });
}

test("a Personal account and its decision remain selectable on a narrow phone", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 320, height: 726 });
  await page.goto("/");
  await expect(page.getByLabel("Ask a follow-up")).toBeVisible();
  await page.keyboard.press("Control+k");
  const commands = page.getByLabel("Search commands");
  await commands.fill("Open Personal ledger");
  await commands.press("Enter");
  await expect(page.getByText("Start your personal ledger")).toBeVisible();
  await page.getByLabel("Ask a follow-up").tap();
  const context = page.locator('[data-slot="composer-context-strip"]');
  const account = context.getByRole("button", { name: "Switch account" });
  await expect(account).toBeInViewport({ ratio: 1 });
  await expect(
    context.getByRole("button", { name: "Switch decision" }),
  ).toBeInViewport({ ratio: 1 });
  expect(await context.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await page.screenshot({ path: info.outputPath("personal.png") });
  await account.tap();
  await expect(
    page.getByRole("menuitem", { name: "Manage accounts" }),
  ).toBeVisible();
});

test("an idle composer keeps automatic sharing visible", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.locator('[data-mobile-tab="ask"]').tap();
  await page.getByRole("button", { name: "Sharing permissions" }).tap();
  await page
    .getByRole("switch", { name: "Explain totals automatically" })
    .tap();
  await page.getByRole("button", { name: "Done", exact: true }).tap();
  await expect(page.getByLabel("Message Daykeel")).not.toBeFocused();
  const sharing = page.getByRole("button", {
    name: /What gets sent.*totals too/,
  });
  await expect(sharing).toBeInViewport({ ratio: 1 });
  await sharing.tap();
  await expect(page.getByText(/Automatic sharing is on/)).toBeVisible();
});

test("tapping a suggestion keeps generation and failure actions visible", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let finish!: () => void;
  const gate = new Promise<void>((resolve) => {
    finish = resolve;
  });
  await page.route("**/api/generate", async (route) => {
    await gate;
    await route.fulfill({ status: 422 });
  });
  await page.goto("/");
  const composer = page.locator('[data-slot="composer-shell"]');
  await composer.getByLabel("Ask a follow-up").tap();
  await composer
    .getByRole("group", { name: "Suggested questions" })
    .getByRole("button")
    .first()
    .tap();
  try {
    await expect(
      composer.getByRole("button", { name: "Stop generation" }),
    ).toBeVisible();
  } finally {
    finish();
  }
  await expect(composer.getByRole("alert")).toContainText("invalid layout");
  await expect(composer.getByRole("button", { name: "Retry" })).toBeVisible();
  await composer.getByRole("button", { name: "Dismiss message" }).tap();
  await expect(
    composer.locator('[data-slot="composer-context-strip"]'),
  ).toBeHidden();
});
