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
    await expect(composer.locator("form")).toHaveAttribute(
      "data-compact",
      "true",
    );
    await page.evaluate(() => document.fonts.ready);
    expect((await field.boundingBox())!.width).toBeGreaterThan(width - 190);
    for (const name of [
      "Edit assumptions",
      "Switch decision",
      "Composer actions",
      "Choose provider and model",
      "Start voice input",
    ]) {
      await expect(composer.getByRole("button", { name })).toBeInViewport({
        ratio: 1,
      });
    }
    await expect(sharing).toBeInViewport({ ratio: 1 });
    expect(
      await context.evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
    await page.screenshot({ path: info.outputPath("plan.png") });
    await field.fill("Change the date");
    await sharing.tap();
    await expect(details).toContainText("purchase and invoice dates");
    await expect(details).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("Escape");
    await expect(details).toBeHidden();
    await expect(field).toHaveValue("Change the date");
    await field.fill("");
    await page.locator('[data-mobile-tab="ask"]').tap();
    await expect(page.locator('[data-mobile-tab="ask"]')).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(composer.getByLabel("Message Daykeel")).toBeVisible();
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
