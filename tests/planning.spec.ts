import { expect, test, type Page } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const mode = (page: Page, name: string) =>
  page.getByRole("radio", { name, exact: true });
const input = (page: Page, name: string) =>
  page.getByLabel(name, { exact: true });
const ledger = (page: Page) =>
  page.evaluate(
    () => JSON.parse(localStorage.getItem("what-if.demo.v1")!).Personal.ledger,
  );

async function openPlanner(page: Page) {
  await page.route("**/api/generate", (route) => route.abort());
  await page.goto("/");
  await button(page, "Import CSV").click();
  await button(page, "Try sample CSV").click();
  await button(page, "Import 5 transactions").click();
  await expect(page.locator(".final")).toContainText("$2,780");
  await page.locator('[data-sidebar-row="planner"] button').first().click();
  await expect(mode(page, "FX stress")).toBeChecked();
  return ledger(page);
}

test("FX and unpaid leave compare against other plans and preserve the ledger across reload", async ({
  page,
}, info) => {
  const original = await openPlanner(page);
  const apply = button(page, "Apply to scenario");
  const change = input(page, "Rate change (%)");
  const closing = page.locator(".final");
  const exposure = page.getByRole("table", {
    name: "Planned foreign payments",
  });
  await expect(exposure).toContainText("−$308");
  await change.fill("-100");
  await expect(apply).toBeDisabled();
  await change.fill("-10");
  await input(page, "From").fill("2027-03-06");
  await expect(exposure).toContainText("$198");
  await expect(exposure).toContainText("$22");
  await expect(closing).toContainText("$2,780");
  await apply.click();
  await expect(closing).toContainText("$2,802");
  await input(page, "From").fill("2027-03-05");
  await button(page, "Update plan").click();
  await expect(closing).toContainText("$2,472");
  await page.screenshot({ path: info.outputPath("planner-fx.png") });
  await mode(page, "FX stress").press("ArrowRight");
  await expect(mode(page, "Unpaid leave")).toBeChecked();
  await expect(page.locator(".tool")).toContainText("Savings needed$498");
  await button(page, "Try one more week").click();
  await expect(input(page, "Last unpaid day")).toHaveValue("2027-04-11");
  await apply.click();
  await expect(closing).toContainText("−$498");
  await page.reload();
  await expect(mode(page, "Unpaid leave")).toBeChecked();
  await expect(closing).toContainText("−$498");
  await button(page, "Clear plan").click();
  await expect(closing).toContainText("$2,472");
  await button(page, "Reset all plans").click();
  await expect(closing).toContainText("$2,780");
  expect(await ledger(page)).toEqual(original);
});

test("payroll, savings and amortization can be combined, edited and cleared on mobile", async ({
  page,
}, info) => {
  const original = await openPlanner(page);
  const apply = button(page, "Apply to scenario");
  const closing = page.locator(".final");
  await mode(page, "Hiring").click();
  await input(page, "Payroll per payday · USD").fill("100");
  await input(page, "Through").fill("2027-03-19");
  await page.getByRole("combobox", { name: "Pay frequency" }).click();
  await page.getByRole("option", { name: "Weekly", exact: true }).click();
  await page.getByRole("switch", { name: "Lock start date" }).click();
  await expect(input(page, "Start date")).toBeDisabled();
  await apply.click();
  await expect(closing).toContainText("$2,480");
  await expect(
    page.getByRole("combobox", { name: "Planned payment" }),
  ).toBeVisible();
  await mode(page, "Savings goal").click();
  await input(page, "Savings target · USD").fill("100.01");
  await input(page, "First contribution").fill("2027-03-31");
  await input(page, "Target date").fill("2027-05-31");
  await page.getByText(/Contributions · 3/).click();
  const deposits = page.getByRole("table", { name: "Contributions schedule" });
  await expect(deposits).toContainText("2027-04-30");
  await expect(deposits).toContainText("$33.33");
  await apply.click();
  await expect(closing).toContainText("$2,379.99");
  await page.setViewportSize({ width: 390, height: 844 });
  await mode(page, "Debt").click();
  await input(page, "Debt balance · USD").fill("1000");
  await input(page, "APR (%)").fill("12");
  await input(page, "Term in months").fill("601");
  await expect(apply).toBeDisabled();
  await input(page, "Term in months").fill("12");
  await page.getByText(/Payments · 12/).click();
  await expect(page.getByText("Hide schedule", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("table", { name: "Payments schedule" }),
  ).toContainText("$88.85");
  await page.screenshot({ path: info.outputPath("planner-debt.png") });
  const audit = await new AxeBuilder({ page }).analyze();
  expect(
    audit.violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .flatMap(({ id, nodes }) =>
        nodes.map((n) => ({ id, html: n.html, reason: n.failureSummary })),
      ),
  ).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await apply.click();
  await expect(page.locator(".tool")).toContainText("3 applied");
  await page.reload();
  await expect(input(page, "Debt balance · USD")).toHaveValue("1000");
  await input(page, "Debt balance · USD").fill("600");
  await input(page, "APR (%)").fill("0");
  await button(page, "Update plan").click();
  await expect(closing).toContainText("$1,779.99");
  await button(page, "Clear plan").click();
  await expect(closing).toContainText("$2,379.99");
  await button(page, "Reset all plans").click();
  await expect(closing).toContainText("$2,780");
  expect(await ledger(page)).toEqual(original);
});

test("changing the stressed currency affects only the selected planned payments", async ({
  page,
}) => {
  await page.route("**/api/generate", (route) => route.abort());
  await page.goto("/");
  await button(page, "Import CSV").click();
  await page.locator("input[type=file]").setInputFiles({
    name: "foreign-payments.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      [
        "Date,Description,Amount,Currency,Kind,Status,USD per unit",
        "2027-03-01,Studio deposit,100,EUR,income,settled,1.20",
        "2027-03-05,Client invoice,100,EUR,invoice,planned,1.10",
        "2027-03-05,Lighting,-10000,JPY,expense,planned,0.006",
        "2027-03-06,Commission,-10,EUR,bill,planned,1.50",
      ].join("\n"),
    ),
  });
  await button(page, "Import 4 transactions").click();
  await expect(page.locator(".final")).toContainText("$155");
  const original = await ledger(page);
  await page.locator('[data-sidebar-row="planner"] button').first().click();
  const exposure = page.getByRole("table", {
    name: "Planned foreign payments",
  });
  await expect(exposure).toContainText("−$9.50");
  await button(page, "Apply to scenario").click();
  await expect(page.locator(".final")).toContainText("$145.50");
  await page.getByRole("combobox", { name: "Foreign currency" }).click();
  await page.getByRole("option", { name: "JPY", exact: true }).click();
  await expect(exposure).toContainText("$110");
  await expect(exposure).toContainText("$54");
  await button(page, "Update plan").click();
  await expect(page.locator(".final")).toContainText("$161");
  expect(await ledger(page)).toEqual(original);
});
