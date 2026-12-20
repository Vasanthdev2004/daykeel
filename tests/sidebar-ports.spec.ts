import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route("**/api/generate", (route) => route.abort());
  await page.goto("/");
  await expect(page.locator("h1")).toContainText("camera");
});

test("tablet sidebar stays clear of the status bar and home indicator", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1032, height: 1376 });
  const sidebar = page.locator('[data-slot="sidebar-inner"]');
  const brand = sidebar.getByText("Daykeel", { exact: true });
  const toggle = page.locator('[data-slot="sidebar-trigger"]');
  const footer = sidebar.locator('[data-slot="sidebar-footer"]');
  for (const control of [brand, toggle, footer])
    await expect(control).toBeVisible();
  await page.evaluate(() => {
    document.documentElement.style.setProperty("--safe-area-inset-top", "32px");
    document.documentElement.style.setProperty(
      "--safe-area-inset-bottom",
      "20px",
    );
  });
  const logo = (await brand.boundingBox())!;
  const button = (await toggle.boundingBox())!;
  const bottom = (await footer.boundingBox())!;
  expect(logo.y).toBeGreaterThanOrEqual(32);
  expect(button.y).toBeGreaterThanOrEqual(32);
  expect(
    Math.abs(logo.y + logo.height / 2 - button.y - button.height / 2),
  ).toBeLessThan(2);
  expect(bottom.y + bottom.height).toBeLessThanOrEqual(1376 - 20);
});

test("sidebar row shows its preview and swaps the date for pin and menu actions", async ({
  page,
}) => {
  const row = page.locator('[data-sidebar-row="timing"]');
  const trigger = row.getByRole("button", { name: "Actions for Late payment" });
  await row.hover();
  await row.getByText("Late payment", { exact: true }).hover();
  await expect(page.locator("[data-slot=tooltip-popup]")).toContainText(
    "Below reserve on March 12",
  );
  const title = row.getByRole("button", { name: /Needs attention/ });
  await title.press("Tab");
  const pin = row.getByRole("button", { name: "Pin Late payment" });
  await expect(pin).toBeFocused();
  await pin.press("Enter");
  await expect(page.getByText("Pinned", { exact: true })).toBeVisible();
  await expect(title).toBeFocused();
  await row.hover();
  await trigger.click();
  await expect(
    page.getByRole("menuitem", { name: "Discard copy" }),
  ).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await trigger.press("Enter");
  await page.getByRole("menuitem", { name: "Unpin decision" }).click();
  await expect(page.getByText("Pinned", { exact: true })).toBeHidden();
  await expect(
    page.locator('[data-sidebar-row="purchase"] [aria-current="page"]'),
  ).toBeVisible();
});

test("right click and Shift+F10 operate on the chosen row, discard requires confirmation", async ({
  page,
}) => {
  const row = page.locator('[data-sidebar-row="timing"]');
  const title = row.getByRole("button", { name: /Needs attention/ });
  await title.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Duplicate scenario" }).click();
  const copy = page.getByRole("dialog", { name: "Duplicate scenario" });
  await expect(copy.getByRole("textbox")).toHaveValue(/Late payment/);
  await copy.getByRole("textbox").fill("Later invoice");
  await copy.getByRole("button", { name: "Create copy" }).click();
  const copyTitle = page.locator(
    '[data-sidebar-row="copy-1"] [aria-current="page"]',
  );
  await copyTitle.press("Shift+F10");
  await page.getByRole("menuitem", { name: "Discard copy" }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await copyTitle.press("Shift+F10");
  await page.getByRole("menuitem", { name: "Discard copy" }).click();
  await page.getByRole("button", { name: "Discard copy" }).click();
  await expect(page.locator('[data-sidebar-row="copy-1"]')).toHaveCount(0);
  await expect(title).toBeVisible();
  await title.press("F2");
  const rename = page.getByRole("dialog", { name: "Rename decision" });
  await rename
    .getByRole("textbox", { name: "Decision name" })
    .fill("Client timing");
  await rename.getByRole("button", { name: "Rename" }).click();
  await expect(row).toContainText("Client timing");
  await page.reload();
  await expect(row).toContainText("Client timing");
});

test("the phone sheet exposes a full-size menu even with a fine pointer", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.locator('[data-mobile-tab="decisions"]').click();
  const row = page.locator('[data-sidebar-row="timing"]');
  const trigger = row.getByRole("button", { name: "Actions for Late payment" });
  await expect(trigger).toHaveCSS("pointer-events", "auto");
  await expect(trigger).toHaveCSS("width", "44px");
  await expect(trigger).toHaveCSS("height", "44px");
  await expect(
    row.getByText("Short Mar 12").filter({ visible: true }),
  ).toHaveCount(1);
  await trigger.click();
  await expect(
    page.getByRole("menuitem", { name: "Pin decision" }),
  ).toBeVisible();
});

test.describe("touch sidebar", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test("row actions open without hover and hand off to the rename dialog", async ({
    page,
  }) => {
    await page.locator("[data-mobile-tab='decisions']").tap();
    const sheet = page.getByRole("dialog", { name: "Decisions" });
    await sheet.getByRole("button", { name: "Actions for Late payment" }).tap();
    await page.getByRole("menuitem", { name: "Rename" }).tap();
    await expect(sheet).toBeHidden();
    await expect(
      page.getByRole("textbox", { name: "Decision name" }),
    ).toHaveValue("Late payment");
  });
});
