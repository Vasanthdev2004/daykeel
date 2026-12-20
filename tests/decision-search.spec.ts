import { expect, test, type Page } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";

const search = { name: "Search decisions", exact: true };

function decisionSearch(page: Page) {
  const dialog = page.getByRole("dialog", search);
  return {
    dialog,
    input: dialog.getByRole("combobox", search),
    results: dialog.getByRole("option"),
    current: page.getByLabel("Decision breadcrumb"),
  };
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-work-header]")).toBeVisible();
});

test("arrow keys move the highlight and Enter opens the highlighted decision", async ({
  page,
}) => {
  const { dialog, input, results, current } = decisionSearch(page);
  await page.getByRole("button", search).click();
  await expect(input).toBeFocused();
  await expect(results).toHaveCount(3);
  const camera = dialog.getByRole("option", { name: /Camera purchase/ });
  const late = dialog.getByRole("option", { name: /Late payment/ });
  await expect(camera).toHaveAttribute("data-highlighted");
  await input.press("ArrowDown");
  await expect(late).toHaveAttribute("data-highlighted");
  await input.press("ArrowUp");
  await expect(camera).toHaveAttribute("data-highlighted");
  await input.press("ArrowDown");
  await input.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(current).toContainText("Late payment");
});

test("a question fragment finds a decision without matching its title", async ({
  page,
}) => {
  const { dialog, input, results, current } = decisionSearch(page);
  await page.getByRole("button", search).click();
  await input.fill("  CLIENT pays  ");
  await expect(results).toHaveCount(1);
  await expect(dialog.getByText("1 match", { exact: true })).toBeVisible();
  await expect(
    dialog.getByRole("option", {
      name: /Late payment.*What if the client pays late/i,
    }),
  ).toBeVisible();
  await input.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(current).toContainText("Late payment");
});

test("search stays in Studio, clears an empty result and cancels without switching", async ({
  page,
}) => {
  const { dialog, input, results, current } = decisionSearch(page);
  await page.getByRole("button", search).click();
  await expect(results).toHaveCount(3);
  // The laptop is in Household. It should never surface in Studio.
  await input.fill("Laptop purchase");
  await expect(results).toHaveCount(0);
  await expect(dialog.getByText("No matching decisions")).toBeVisible();
  await input.press("Enter");
  await expect(dialog).toBeVisible();
  await dialog
    .getByRole("button", { name: "Clear search", exact: true })
    .click();
  await expect(input).toHaveValue("");
  await expect(input).toBeFocused();
  await expect(results).toHaveCount(3);
  await input.press("ArrowDown");
  await input.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(current).toContainText("Camera purchase");
  await expect(page.getByRole("button", search)).toBeFocused();
});

test("the global command palette also finds a decision by its question", async ({
  page,
}) => {
  await page.keyboard.press("Control+k");
  const input = page.getByRole("combobox", { name: "Search commands" });
  await input.fill("client pays");
  await expect(
    page.getByRole("option", { name: /Late payment/ }),
  ).toBeVisible();
  await input.press("Enter");
  await expect(page.getByLabel("Decision breadcrumb")).toContainText(
    "Late payment",
  );
});

test.describe("phone decision search", () => {
  test.use({
    hasTouch: true,
    viewport: { width: 390, height: 844 },
    storageState: { cookies: [], origins: [] },
  });

  test("Personal search scrolls independently with a short phone viewport", async ({
    page,
  }) => {
    const { dialog, input, results } = decisionSearch(page);
    const decisions = page.locator('[data-mobile-tab="decisions"]');
    await decisions.tap();
    await page.getByRole("button", { name: "Switch to Personal" }).tap();
    await decisions.tap();
    await page.getByRole("button", search).tap();
    await expect(results).toHaveCount(7);
    await page.setViewportSize({ width: 320, height: 350 });
    await results.last().scrollIntoViewIfNeeded();
    await expect(results.last()).toBeInViewport({ ratio: 0.95 });
    await expect(input).toBeInViewport({ ratio: 1 });
    const scan = await new AxeBuilder({ page })
      .include('[data-slot="command-dialog-popup"]')
      .withTags(["wcag2a", "wcag2aa"])
      .analyze();
    expect(scan.violations.map((violation) => violation.id)).toEqual([]);
    await dialog.getByRole("button", { name: "Cancel search" }).tap();
    await expect(dialog).toBeHidden();
    const list = page.getByRole("dialog", { name: "Decisions", exact: true });
    await expect(list.getByRole("button", search)).toBeVisible();
    await list.getByRole("button", { name: "Close navigation" }).tap();
    await expect(decisions).toBeVisible();
  });

  test("a tap opens the selected plan and dismisses both overlays", async ({
    page,
  }) => {
    const { dialog, input, current } = decisionSearch(page);
    const sheet = page.getByRole("dialog", { name: "Decisions", exact: true });
    await page.locator('[data-mobile-tab="decisions"]').tap();
    await sheet.getByRole("button", search).tap();
    await expect(dialog).toBeVisible();
    await input.fill("spending");
    await dialog.getByRole("option", { name: /Spending limit/i }).tap();
    await expect(dialog).toBeHidden();
    await expect(sheet).toBeHidden();
    await expect(current).toContainText("Spending limit");
    await expect(page.locator('[data-mobile-tab="plan"]')).toHaveAttribute(
      "aria-current",
      "page",
    );
  });
});
