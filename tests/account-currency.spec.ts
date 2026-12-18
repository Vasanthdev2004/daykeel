import { expect, test, type Page } from "@playwright/test";

async function runCommand(page: Page, command: string) {
  await page.keyboard.press("Control+k");
  const picker = page.getByLabel("Search commands");
  await picker.fill(command);
  await picker.press("Enter");
}

async function chooseCurrency(page: Page, currency: string) {
  await page.getByLabel("Search currencies").fill(currency);
  await page.getByRole("option", { name: currency, exact: true }).click();
}

for (const scenario of [
  {
    currency: "JPY",
    width: 1440,
    deposit: "1200",
    precisionError: "1200.1",
    rate: "150",
    opening: "¥1,200",
    charge: "−¥302",
    closing: "¥898",
    tick: "JPY 1K",
  },
  {
    currency: "KWD",
    width: 390,
    deposit: "12.345",
    precisionError: "12.3456",
    rate: "0.35",
    opening: "KWD 12.345",
    charge: "−KWD 0.704",
    closing: "KWD 11.641",
    tick: "KWD 5",
  },
]) {
  const { currency, width } = scenario;
  test(
    currency +
      " account keeps native precision and dated settlement through reload",
    async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.route("**/api/generate", (route) => route.abort());
      await page.goto("/");
      await expect(page.locator("h1")).toContainText("camera");
      await runCommand(page, "Open Personal ledger");
      await expect(page.getByText("Start your personal ledger")).toBeVisible();
      if (width < 980) await runCommand(page, "Edit assumptions");
      const inspector = page.locator(".inspector");
      await inspector
        .getByRole("button", { name: "Account currency · USD" })
        .click();
      await chooseCurrency(page, currency);
      await expect(
        inspector.getByText(currency + " account", { exact: true }),
      ).toBeVisible();
      await inspector.getByRole("button", { name: "Add transaction" }).click();
      const form = page.getByRole("dialog", {
        name: "Add transaction",
        exact: true,
      });
      const field = (name: string) => form.getByLabel(name, { exact: true });
      const save = form.getByRole("button", { name: "Save transaction" });
      await expect(form).toContainText(currency + " account");
      await expect(form.getByRole("button", { name: "Currency" })).toHaveText(
        currency,
      );
      await field("Description").fill("Opening deposit");
      await field("Date").fill("2024-12-31");
      await field("Type").click();
      await page.getByRole("option", { name: "Income", exact: true }).click();
      await field("Status").click();
      await page.getByRole("option", { name: "Settled", exact: true }).click();
      await field("Amount").fill(scenario.precisionError);
      await save.click();
      await expect(form.getByRole("alert")).toContainText(
        "Enter a positive " + currency,
      );
      await field("Amount").fill(scenario.deposit);
      await save.click();

      const chart = page.locator("article .timeline");
      await expect(chart.locator(".final")).toContainText(scenario.opening);
      await runCommand(page, "Add transaction");
      await field("Description").fill("Imported stationery");
      await field("Date").fill("2025-01-02");
      await field("Status").click();
      await page.getByRole("option", { name: "Settled", exact: true }).click();
      await form.getByRole("button", { name: "Currency" }).click();
      await chooseCurrency(page, "USD");
      await field("Amount").fill("2.01");
      // Both quotes produce an exact half minor unit on the debit.
      await field(currency + " per USD").fill(scenario.rate);
      await expect(form).toContainText(scenario.charge);
      await save.click();
      await expect(chart.locator(".final")).toContainText(scenario.closing);
      await page.reload();
      await expect(chart.locator(".final")).toContainText(scenario.closing);
      await expect(
        chart.getByText(scenario.tick, { exact: true }),
      ).toBeAttached();
      const timeline = chart.getByRole("slider", { name: "Timeline date" });
      await timeline.press("Home");
      await expect(timeline).toHaveAttribute(
        "aria-valuetext",
        "Dec 31, 2024, " + scenario.opening,
      );
      await timeline.press("End");
      await expect(chart.getByRole("tooltip")).toContainText(scenario.closing);
      await chart.getByRole("radio", { name: "Daily balances" }).click();
      const table = chart.getByRole("table", {
        name: "Daily cash balances in " + currency,
      });
      await expect(table).toContainText(scenario.opening);
      await expect(table).toContainText(scenario.closing);
      await chart.getByRole("button", { name: "Manage transactions" }).click();
      const list = page.getByRole("dialog", {
        name: "Transactions",
        exact: true,
      });
      const row = list.getByRole("row", { name: /Imported stationery/ });
      await expect(row).toContainText("$2.01");
      await expect(row).toContainText(scenario.charge);
      await row
        .getByRole("button", { name: "Edit Imported stationery" })
        .click();
      await expect(
        page
          .getByRole("dialog", { name: "Edit transaction" })
          .getByLabel(currency + " per USD"),
      ).toHaveValue(scenario.rate);
    },
  );
}
