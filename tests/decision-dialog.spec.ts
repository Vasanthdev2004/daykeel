import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const picker = (page: Page) =>
  page.getByRole("dialog", { name: "New decision" });

test.use({ storageState: { cookies: [], origins: [] } });
test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-today]")).toBeVisible();
});

test("new decisions open the selected plan from Today and can be undone", async ({
  page,
}) => {
  const create = button(page, "New decision");
  await create.click();
  const dialog = picker(page);
  const payment = dialog.getByRole("button", {
    name: /Late payment.*What if the client pays late/,
  });
  await expect(payment).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(create).toBeFocused();
  await create.press("Enter");
  await payment.click();
  await expect(dialog).toBeHidden();
  await expect(page.locator("[data-today]")).toBeHidden();
  await expect(page.getByLabel("Decision breadcrumb")).toContainText(
    "Late payment · 1",
  );
  await button(page, "Undo").click();
  await expect(page.getByLabel("Decision breadcrumb")).toContainText(
    "Camera purchase",
  );
  await expect(page.getByText("Late payment · 1", { exact: true })).toHaveCount(
    0,
  );
});

test("templates can be saved and opened directly from the decision picker", async ({
  page,
}) => {
  await button(page, "New decision").click();
  const templates = page.getByRole("button", { name: /^Decision templates/ });
  await templates.click();
  await page.getByLabel("Template name").fill("Camera timeline");
  await button(page, "Save template").click();
  await expect(
    page.getByText("Camera timeline", { exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await button(page, "New decision").click();
  await expect(templates).toContainText("1 saved");
  await templates.click();
  await page.getByText("Camera timeline", { exact: true }).click();
  await expect(page.locator("[data-today]")).toBeHidden();
  await expect(page.getByLabel("Decision breadcrumb")).toContainText(
    "Camera timeline",
  );
});

test.describe("compact decision controls", () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 640 } });

  test("the last Personal choice scrolls into view above the template button", async ({
    page,
  }) => {
    const decisions = page.locator('[data-mobile-tab="decisions"]');
    await decisions.tap();
    await button(page, "Switch to Personal").tap();
    await decisions.tap();
    await expect(button(page, "Personal Workspace")).toBeVisible();
    await button(page, "New decision").tap();
    const dialog = picker(page);
    const last = dialog.getByRole("button", { name: /^Subscriptions/ });
    const footer = button(page, "Decision templates Save or import");
    for (const size of [
      { width: 320, height: 640 },
      { width: 539, height: 390 },
    ]) {
      await page.setViewportSize(size);
      await last.scrollIntoViewIfNeeded();
      await expect(last).toBeInViewport({ ratio: 0.97 });
      await expect(footer).toBeInViewport({ ratio: 1 });
      await expect(dialog.getByRole("heading")).toBeInViewport({ ratio: 1 });
      expect(
        await dialog.evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBeLessThanOrEqual(1);
    }
    const scan = await new AxeBuilder({ page })
      .include('[data-slot="dialog-popup"]')
      .analyze();
    expect(scan.violations.map(({ id }) => id)).toEqual([]);
    await last.tap();
    await expect(page.locator('[data-mobile-tab="plan"]')).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(page.getByLabel("Decision breadcrumb")).toContainText(
      "Subscriptions · 1",
    );
  });

  test("Today leaves room for shortcuts, and duplicate keeps its actions above the keyboard", async ({
    page,
  }) => {
    const tools = page.getByRole("navigation", { name: "Planning tools" });
    await expect(tools.getByRole("button")).toHaveCount(4);
    await page.evaluate(() => document.fonts.ready);
    const labels = tools.locator("button > span:last-child");
    expect(
      await labels.evaluateAll((els) =>
        els.every(
          (el) =>
            el.clientHeight <=
              parseFloat(getComputedStyle(el).lineHeight) + 1 &&
            el.scrollWidth <= el.clientWidth + 1,
        ),
      ),
    ).toBe(true);
    await expect(button(page, "Compare")).toBeHidden();
    await expect(
      button(page, "Decision actions for Camera purchase"),
    ).toBeHidden();
    await page.locator("[data-mobile-tab='plan']").tap();
    await button(page, "Decision actions for Camera purchase").tap();
    await expect(
      page.getByRole("menuitem", { name: "Compare with original" }),
    ).toBeVisible();
    await page.getByRole("menuitem", { name: "Duplicate scenario" }).tap();
    const field = page.getByRole("textbox", { name: "Scenario name" });
    await field.fill("Second camera");
    await page.setViewportSize({ width: 320, height: 294 });
    await expect(field).toBeInViewport({ ratio: 1 });
    await expect(button(page, "Cancel")).toBeInViewport({ ratio: 1 });
    await button(page, "Create copy").tap();
    await page.setViewportSize({ width: 320, height: 640 });
    await expect(page.getByLabel("Decision breadcrumb")).toContainText(
      "Second camera",
    );
    await expect(
      page.locator("[data-work-actions] button:visible"),
    ).toHaveCount(2);
    await button(page, "Decision actions for Second camera").tap();
    await page.getByRole("menuitem", { name: "Compare with original" }).tap();
    await expect(page.locator(".compare")).toBeVisible();
  });
});
