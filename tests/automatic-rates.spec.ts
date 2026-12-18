import { expect, test, type Page } from "@playwright/test";
import type { RateRequest } from "../src/lib/rates-client";

const euro = { base: "EUR", quote: "USD", date: "2025-03-16" };
const yen = { ...euro, base: "JPY" };
const quote = (pair: RateRequest, rate: string) => ({
  ...pair,
  rate,
  observed: "2025-03-14",
  source: "Frankfurter",
});
const inspector = (page: Page) => page.locator(".inspector");
const automatic = (page: Page) =>
  inspector(page).getByRole("switch", { name: "Automatic rates" });
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const entry = (page: Page, label: string) =>
  inspector(page).getByRole("button").filter({ hasText: label });

async function importRows(page: Page, rows: string[]) {
  await page.route("**/api/generate", (route) => route.abort());
  await page.goto("/");
  await expect(page.locator("h1")).toContainText("camera");
  await button(page, "Import CSV").click();
  await page.locator("input[type=file]").setInputFiles({
    name: "private-statement.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      [
        "Date,Description,Amount,Currency,Status,Rate",
        "2025-03-01,Private deposit,1000,USD,settled,",
        ...rows.map((row) => euro.date + "," + row),
      ].join("\n"),
    ),
  });
  await button(page, "Import " + (rows.length + 1) + " transactions").click();
  await expect(page.locator(".verdict")).toContainText("Rate needed");
  await expect(button(page, "Fetch rates")).toBeEnabled();
  await expect(automatic(page)).not.toBeChecked();
}

test("opt-in quotes update planned payments and preserve manual rates and actual settlement through reload", async ({
  page,
}) => {
  const requests: unknown[] = [];
  await page.route("**/api/rates", (route) => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({
      json: { quotes: [quote(euro, requests.length === 1 ? "1.2" : "1.3")] },
    });
  });
  // All four rows share a pair and date. Only the two unpriced payments
  // may use the initial quote, and only the planned payment may refresh.
  await importRows(page, [
    "Manual fee,-20,EUR,settled,1.50",
    "Bank debit,-12,EUR,settled,",
    "Planned goods,-40,EUR,planned,",
    "Settled goods,-10,EUR,settled,",
  ]);
  await entry(page, "Bank debit").click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("#transaction-settlement").fill("14.73");
  await expect(dialog.locator("#transaction-rate")).toBeDisabled();
  await button(page, "Save transaction").click();
  await expect(dialog).toBeHidden();
  expect(requests).toEqual([]);

  await automatic(page).click();
  await expect(page.locator(".final")).toContainText("$895.27");
  expect(requests).toEqual([{ requests: [euro] }]);
  const planned = entry(page, "Planned goods");
  await expect(planned).toContainText("Frankfurter");
  await expect(planned).toContainText("Observed 2025-03-14");
  await expect(planned).toContainText(/Fetched \d{4}-\d{2}-\d{2}/);
  await expect(entry(page, "Settled goods")).toContainText("1.2");
  await expect(entry(page, "Manual fee")).toContainText("1.50");
  await expect(entry(page, "Bank debit")).toContainText("Fixed settlement");

  await button(page, "Refresh rates").click();
  await expect(page.locator(".final")).toContainText("$891.27");
  await page.reload();
  await expect(automatic(page)).toBeChecked();
  await expect(page.locator(".final")).toContainText("$891.27");
  await expect(planned).toContainText("1.3");
  await expect(entry(page, "Settled goods")).toContainText("1.2");
  await entry(page, "Bank debit").click();
  await expect(dialog.locator("#transaction-settlement")).toHaveValue("14.73");
  await page.keyboard.press("Escape");
  await planned.click();
  await dialog.locator("#transaction-rate").fill("1.4");
  await button(page, "Save transaction").click();
  await expect(page.locator(".final")).toContainText("$887.27");
  await expect(planned).toContainText("Manual");
  expect(requests).toEqual([{ requests: [euro] }, { requests: [euro] }]);
});

test("a failed lookup and partial retry keep the forecast blocked until every missing pair is priced", async ({
  page,
}) => {
  const requests: unknown[] = [];
  await page.route("**/api/rates", (route) => {
    requests.push(route.request().postDataJSON());
    if (requests.length === 1)
      return route.fulfill({ status: 502, json: { error: "Unavailable" } });
    const result =
      requests.length === 2 ? quote(euro, "1.5") : quote(yen, "0.007");
    return route.fulfill({ json: { quotes: [result] } });
  });
  await importRows(page, [
    "European supplies,-10,EUR,planned,",
    "Japan supplies,-100,JPY,planned,",
  ]);
  await automatic(page).click();
  const retry = button(page, "Retry rates");
  await expect(retry).toBeEnabled();
  await expect(page.locator(".verdict")).toContainText("Rate needed");
  await retry.click();
  await expect(entry(page, "European supplies")).toContainText("Frankfurter");
  await expect(page.locator(".verdict")).toContainText("Japan supplies");
  await retry.click();
  await expect(page.locator(".final")).toContainText("$984.30");
  await expect(retry).toBeHidden();
  expect(requests).toEqual([
    { requests: [euro, yen] },
    { requests: [euro, yen] },
    { requests: [yen] },
  ]);
});

test("live Frankfurter fills a foreign entry through the local route", async ({
  page,
}) => {
  test.skip(
    process.env.WHAT_IF_LIVE_RATES !== "1",
    "Opt-in provider request using a fictional ledger",
  );
  await importRows(page, ["Example purchase,-10,EUR,settled,"]);
  const pending = page.waitForResponse((r) => r.url().endsWith("/api/rates"));
  await automatic(page).click();
  const response = await pending;
  expect(response.ok()).toBe(true);
  expect(response.request().postDataJSON()).toEqual({ requests: [euro] });
  const { quotes } = await response.json();
  expect(quotes).toHaveLength(1);
  const [q] = quotes;
  expect(q.observed <= euro.date).toBeTruthy();
  expect(q.source).toBe("Frankfurter");
  await expect(entry(page, "Example purchase")).toContainText(
    "Observed " + q.observed,
  );
  await expect(page.locator(".verdict")).toContainText("On track");
  await page.reload();
  await expect(entry(page, "Example purchase")).toContainText(q.rate);
});
