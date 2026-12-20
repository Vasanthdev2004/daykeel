import { test, expect, type Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
async function selectDecision(page: Page, name: string) {
  await page.getByRole("button", { name: /^Switch decision · .+/ }).click();
  await page.getByRole("menuitemradio", { name, exact: true }).click();
}

test.beforeEach(async ({ page }) => {
  await page.route("**/api/generate", (route) => route.abort());
  await page.goto("/");
  await expect(page.locator("h1")).toContainText("camera");
});

async function dragSlider(page: Page, name: string, fraction: number) {
  const slider = page.locator('[data-slot="slider-control"]').filter({
    has: page.getByRole("slider", { name, exact: true }),
  });
  await slider.scrollIntoViewIfNeeded();
  const box = (await slider.boundingBox())!;
  const center = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * 0.4, center);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * fraction, center, { steps: 14 });
  await page.mouse.up();
}

test("reserve edits stay precise and a drag is one undo step", async ({
  page,
}) => {
  const slider = page.getByRole("slider", { name: "Reserve slider" });
  const reserve = page.getByLabel("Minimum reserve");
  await reserve.fill("830.12");
  await reserve.press("Enter");
  await expect(slider).toHaveAttribute("aria-valuetext", "$830.12");
  await reserve.fill("975");
  await reserve.press("Escape");
  await expect(reserve).toHaveValue("830.12");
  await dragSlider(page, "Reserve slider", 0.5);
  await expect(reserve).toHaveValue("2000");
  await slider.press("ArrowRight");
  await expect(reserve).toHaveValue("2050");
  await button(page, "Undo").click();
  await expect(reserve).toHaveValue("2000");
  await button(page, "Undo").click();
  await expect(reserve).toHaveValue("830.12");
  await button(page, "Restore $800 reserve").click();
  await expect(reserve).toHaveValue("800");
  await expect(reserve).toBeFocused();
});

test("a missing rate can be restored without changing the other currency", async ({
  page,
}) => {
  const euro = page.getByLabel("USD per EUR");
  const yen = page.getByLabel("JPY per USD");
  await yen.fill("147.003");
  await yen.press("Enter");
  await euro.fill("");
  await euro.press("Enter");
  await expect(page.locator(".verdict")).toContainText("Rate needed");
  await button(page, "Restore EUR rate").click();
  await expect(euro).toHaveValue("1.10");
  await expect(euro).toBeFocused();
  await expect(yen).toHaveValue("147.003");
  await expect(page.locator(".verdict")).toContainText("On track");
});

test("price slider and amount share the one-yen limit", async ({ page }) => {
  await selectDecision(page, "Spending limit");
  const price = page.getByLabel("Purchase price in yen");
  const slider = page.getByRole("slider", {
    name: "Purchase price",
    exact: true,
  });
  await button(page, "Use limit").click();
  await expect(slider).toHaveAttribute("aria-valuetext", "¥15,000");
  await expect(button(page, "Use limit")).toBeDisabled();
  await slider.press("ArrowRight");
  await expect(price).toHaveValue("15001");
  await expect(page.locator(".verdict")).toContainText("$799.99");
  await expect(button(page, "Try ¥1 more")).toBeDisabled();
  await dragSlider(page, "Purchase price", 0.75);
  await expect(price).not.toHaveValue("15001");
  await button(page, "Undo").click();
  await expect(price).toHaveValue("15001");
  await button(page, "Restore original price").click();
  await expect(price).toHaveValue("180000");
  await page.setViewportSize({ width: 390, height: 844 });
  const marks = page.locator(".tool [data-slot=slider-marks]");
  await expect(marks).toContainText("Limit");
  expect(
    await marks.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
});

test("review filters changed rows and opens source calculations", async ({
  page,
}) => {
  await selectDecision(page, "Late payment");
  const assumptions = button(page, "Assumptions");
  const review = button(page, "Review");
  await assumptions.focus();
  await page.keyboard.press("ArrowRight");
  await expect(review).toBeFocused();
  await page.keyboard.press("Space");
  await expect(review).toHaveAttribute("aria-pressed", "true");
  const balances = page.getByRole("table", { name: "March balances" });
  await expect(balances.locator("[data-slot=delta-badge]")).toContainText(
    "−$3,300",
  );
  await page.getByRole("switch", { name: "Changes only" }).click();
  await expect(balances.getByRole("row")).toHaveCount(2);
  await expect(page.locator(".inspector")).toContainText("Mar 5 → Mar 19");
  await balances.getByRole("button", { name: "−$300", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "March 12 calculation" }),
  ).toBeVisible();
  await assumptions.click();
  await expect(page.getByLabel("Minimum reserve")).toBeVisible();
});

test("split inputs and remainder fit a narrow phone and respect the cap", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByLabel("Ask a follow-up").focus();
  await selectDecision(page, "Late payment");
  await page.getByText("Keep March 8 and split the invoice").click();
  const cap = page.getByLabel("Client cap");
  const early = page.getByLabel("Early payment", { exact: true });
  await cap.fill("900");
  await cap.press("Enter");
  await button(page, "Try capped payment").click();
  await expect(early).toHaveValue("900");
  await expect(page.locator(".tool output")).toHaveText("€2,100");
  await expect(page.locator(".verdict")).toContainText("$690");
  await expect(page.locator(".tool")).toHaveCount(1);
  expect(
    await page
      .locator(".tool")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  await cap.fill("0");
  await cap.press("Enter");
  await expect(early).toBeDisabled();
  await expect(early).toHaveValue("0");
  await button(page, "Remove cap").click();
  await expect(cap).toHaveValue("");
  await expect(early).toBeEnabled();
});
