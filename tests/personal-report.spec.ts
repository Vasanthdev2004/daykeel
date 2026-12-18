import { expect, test, type Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const report = (page: Page) =>
  page.getByRole("region", { name: "Personal report" });
const workspace = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("what-if.demo.v1")!));
async function select(page: Page, picker: string, currency: string) {
  await button(page, picker).click();
  await page.getByLabel("Search currencies").fill(currency);
  await page.getByRole("option", { name: currency, exact: true }).click();
}

test.beforeEach(async ({ page }) => {
  await page.route("**/api/generate", (route) => route.abort());
  await page.goto("/");
  await expect(page.locator("h1")).toContainText("camera");
});

test("manual reporting quotes persist without changing the decision, ledger or any posting", async ({
  page,
}) => {
  await button(page, "Import CSV").click();
  await button(page, "Try sample CSV").click();
  await button(page, "Import 5 transactions").click();
  await page.locator('[data-sidebar-row="limit"] button').first().click();
  const spend = page.getByLabel("Proposed purchase", { exact: true });
  await spend.fill("3000");
  await spend.press("Enter");
  const chart = page.locator("article .timeline");
  await expect(chart.locator(".final")).toContainText("−$220");
  await chart.getByRole("radio", { name: "Daily balances" }).click();
  const verdict = page.locator("article .verdict");
  await expect(verdict).toContainText("Reserve at risk");
  const previousVerdict = await verdict.innerText();
  const previousPostings = await chart.getByRole("table").innerText();
  const before = await workspace(page);
  await button(page, "Compare").click();
  await expect(button(page, "Reporting currency")).toHaveText("USD");
  await select(page, "Reporting currency", "JPY");
  const quote = report(page).getByLabel("JPY per USD");
  await expect(quote).toHaveValue("");
  await expect(report(page)).toContainText("Enter a rate");
  for (const bad of ["0", "-1", "1.123456789"]) {
    await quote.fill(bad);
    await expect(quote).toHaveAttribute("aria-invalid", "true");
    await expect(report(page).locator("dd")).toHaveCount(0);
  }
  await quote.fill("150");
  await expect(report(page).locator("dd")).toHaveText(["¥417,000", "−¥33,000"]);
  expect(await workspace(page)).toEqual(before);
  expect(await chart.getByRole("table").innerText()).toEqual(previousPostings);
  expect(await verdict.innerText()).toEqual(previousVerdict);
  await page.reload();
  await expect(chart.locator(".final")).toContainText("−$220");
  await button(page, "Compare").click();
  await expect(quote).toHaveValue("150");
  await expect(report(page).locator("dd")).toHaveText(["¥417,000", "−¥33,000"]);
  await quote.fill("");
  await expect(report(page).locator("dd")).toHaveCount(0);
  await quote.fill("150");
  await select(page, "Reporting currency", "EUR");
  await expect(report(page).getByLabel("EUR per USD")).toHaveValue("");
  await button(page, "Reset reporting currency").click();
  await expect(button(page, "Reporting currency")).toHaveText("USD");
  expect(await workspace(page)).toEqual(before);
});

test("mobile reporting preferences follow the account currency and never reuse another pair's quote", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.keyboard.press("Control+k");
  const commands = page.getByLabel("Search commands");
  await commands.fill("Open Personal ledger");
  await commands.press("Enter");
  await expect(page.getByText("Start your personal ledger")).toBeVisible();
  await button(page, "Edit assumptions").click();
  await select(page, "Account currency · USD", "JPY");
  await button(page, "Review").click();
  await expect(button(page, "Reporting currency")).toHaveText("JPY");
  await select(page, "Reporting currency", "KWD");
  const rate = report(page).getByLabel("KWD per JPY");
  await rate.fill("0.002001");
  await button(page, "Assumptions").click();
  await select(page, "Account currency · JPY", "USD");
  await button(page, "Review").click();
  await expect(button(page, "Reporting currency")).toHaveText("USD");
  await button(page, "Assumptions").click();
  await select(page, "Account currency · USD", "JPY");
  const opening = page.locator(".inspector").getByLabel("Opening balance");
  await opening.fill("1000");
  await opening.press("Enter");
  await button(page, "Review").click();
  await expect(rate).toHaveValue("0.002001");
  await expect(report(page).locator("dd")).toHaveText([
    "KWD 2.001",
    "KWD 2.001",
  ]);
  expect(
    await report(page).evaluate((node) => node.scrollWidth <= node.clientWidth),
  ).toBe(true);
  await button(page, "Close inspector").click();
  await expect(page.locator(".verdict")).toContainText("¥1,000");
});
