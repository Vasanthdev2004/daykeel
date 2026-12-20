import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page, type TestInfo } from "@playwright/test";

async function audit(page: Page, info: TestInfo, screen: string) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.allSettled(
      document
        .getAnimations()
        .filter(
          (a) =>
            a.playState === "running" &&
            a.effect?.getComputedTiming().iterations !== Infinity,
        )
        .map((a) => a.finished),
    );
  });
  await page.screenshot({ path: info.outputPath(screen + ".png") });
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect
    .soft(
      violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .flatMap((v) => v.nodes.map((n) => [v.id, n.html, n.failureSummary])),
      screen,
    )
    .toEqual([]);
  expect
    .soft(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
      screen,
    )
    .toBe(true);
}

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const ledger = (page: Page) =>
  page.evaluate(
    () => JSON.parse(localStorage.getItem("what-if.demo.v1")!).Personal.ledger,
  );
async function switchTool(page: Page, name: string) {
  if (page.viewportSize()!.width < 768)
    await page.getByLabel("Ask a follow-up").focus();
  await page.getByRole("button", { name: /^Switch decision · / }).click();
  await page.getByRole("menuitemradio", { name, exact: true }).click();
}
test.beforeEach(async ({ page }) => {
  await page.route("**/api/generate", (route) => route.abort());
  await page.route("**/api/rates", (route) => route.abort());
  await page.goto("/");
  await button(page, "Import CSV").click();
  await page.locator("input[type=file]").setInputFiles({
    name: "charges.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      [
        "Date,Description,Amount,Currency,Status,Rate",
        "2027-03-01,Deposit,1000,USD,settled,",
        "2027-03-02,Film club,-15,USD,settled,",
        "2027-04-02,FILM   CLUB,-12,EUR,settled,1.5",
      ].join("\n"),
    ),
  });
  await button(page, "Import 3 transactions").click();
  await expect(page.locator(".final")).toContainText("$967");
});

test("merchant rules regroup recorded and new charges, survive reload and never rewrite imports", async ({
  page,
}, info) => {
  const original = await ledger(page);
  await switchTool(page, "Spending analysis");
  const totals = page.locator(".decision-dashboard-kv");
  await expect(totals).toContainText("$33");
  const table = page.getByRole("table", { name: "Spending by merchant" });
  await expect(table).toContainText("€12 EUR");
  const april = page.getByRole("button", { name: /Apr 2027/ });
  await expect(april).toContainText("+$3");
  await audit(page, info, "spending");
  await april.click();
  await expect(totals).toContainText("$18");
  await button(page, "All months").click();
  await button(page, "Uncategorized · Categorize Film club").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Matches 2 charges");
  await dialog.getByLabel("Category", { exact: true }).fill("Movies");
  await button(page, "Save rule").click();
  await expect(table).toContainText("Movies");
  await page.reload();
  await button(page, "Edit rule for Film club").click();
  await dialog.getByLabel("Category", { exact: true }).fill("Leisure");
  await button(page, "Save rule").click();
  await expect(table).toContainText("Leisure");
  await page.setViewportSize({ width: 360, height: 780 });
  await audit(page, info, "spending-phone");
  await page.setViewportSize({ width: 1440, height: 900 });
  await button(page, "Add rule").click();
  await dialog.getByLabel("Merchant name").fill("ＦＩＬＭ   club");
  await expect(dialog).toContainText("already exists");
  await button(page, "Cancel").click();
  expect((await ledger(page)).transactions).toEqual(original.transactions);
  await switchTool(page, "Subscriptions");
  await button(page, "Add recurring bill").click();
  await dialog.getByLabel("Merchant name").fill("film Club");
  await dialog.getByLabel("Amount per charge").fill("5");
  await dialog.getByLabel("First due date").fill("2099-06-01");
  await dialog.getByLabel("Occurrences").fill("1");
  await button(page, "Preview schedule").click();
  await button(page, "Confirm schedule").click();
  await switchTool(page, "Spending analysis");
  await expect(
    page.getByRole("list", { name: "Spending by category" }),
  ).toContainText("Leisure$38");
  await expect(table).toContainText("3 charges");
  await button(page, "Delete rule for Film club").click();
  await expect(table).toContainText("Uncategorized");
  await button(page, "Undo").click();
  await expect(table).toContainText("Leisure");
});

async function newSchedule(page: Page) {
  await button(page, "Add recurring bill").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Merchant name").fill("Electricity");
  await dialog.getByLabel("First due date").fill("2099-01-31");
  await dialog.getByLabel("Amount per charge").fill("22.50");
  await dialog.getByRole("button", { name: /Bill currency/ }).click();
  await page.getByLabel("Search currencies").fill("EUR");
  await page.getByRole("option", { name: "EUR", exact: true }).click();
  await expect(
    page.getByRole("dialog", { name: "Choose currency" }),
  ).toBeHidden();
}

test("category rules are local to one account even if the merchant name matches", async ({
  page,
}) => {
  async function saveRule(category: string) {
    await button(page, "Add rule").click();
    const dialog = page.getByRole("dialog", { name: "Add category rule" });
    await dialog.getByLabel("Merchant name").fill("Film club");
    await dialog.getByLabel("Category", { exact: true }).fill(category);
    await button(page, "Save rule").click();
    await expect(button(page, "Edit rule for Film club")).toBeVisible();
  }
  await switchTool(page, "Spending analysis");
  await saveRule("Leisure");
  await button(page, "Accounts and transfers").click();
  const accounts = page.getByRole("dialog", { name: "Accounts and transfers" });
  await accounts.getByRole("button", { name: "Add account" }).click();
  await accounts.getByLabel("Account name").fill("Work");
  await accounts.getByRole("button", { name: "Create account" }).click();
  await expect(accounts.getByRole("button", { name: /Work/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await switchTool(page, "Spending analysis");
  await expect(button(page, "Edit rule for Film club")).toHaveCount(0);
  await saveRule("Client events");
  await page.reload();
  await expect(
    page.getByText("Film club → Client events", { exact: true }),
  ).toBeVisible();
  await button(page, "Accounts and transfers").click();
  await accounts.getByRole("button", { name: /Main account/ }).click();
  await expect(
    page.getByText("Film club → Leisure", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("table", { name: "Spending by merchant" }),
  ).toContainText("2 charges");
});

test("a narrow phone can preview, confirm, inspect, deduplicate and undo a three-month schedule", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await switchTool(page, "Subscriptions");
  const initial = await ledger(page);
  const dialog = page.getByRole("dialog");
  await newSchedule(page);
  await dialog.getByLabel("Assumed USD per EUR").fill("1.1");
  await audit(page, info, "bill-form");
  await button(page, "Preview schedule").click();
  await expect(dialog).toContainText("Feb 28, 2099");
  await expect(dialog).toContainText("Mar 31, 2099");
  await expect(dialog).toContainText("$74.25");
  await audit(page, info, "bill-preview");
  expect(await ledger(page)).toEqual(initial);
  await button(page, "Confirm schedule").click();
  await expect(page.locator(".final")).toContainText("$892.75");
  expect((await ledger(page)).revision).toBe(initial.revision + 1);
  const jan = button(page, "Jan 31, 2099 · 1 charge");
  await expect(jan).toHaveAttribute("aria-pressed", "true");
  await jan.scrollIntoViewIfNeeded();
  await audit(page, info, "calendar");
  await jan.press("ArrowRight");
  await expect(button(page, "Feb 1, 2099 · 0 charges")).toBeFocused();
  await button(page, "Feb 28, 2099 · 1 charge").click();
  await expect(
    button(page, "Electricity €22.50 · Open charge on 2099-02-28"),
  ).toBeVisible();
  await button(page, "Next month").click();
  await expect(button(page, "Mar 31, 2099 · 1 charge")).toBeVisible();
  await newSchedule(page);
  await dialog.getByLabel("Assumed USD per EUR").fill("1.1");
  await button(page, "Preview schedule").click();
  await expect(dialog).toContainText("All dates are already covered");
  await button(page, "Cancel").click();
  expect((await ledger(page)).transactions).toHaveLength(6);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  await page.setViewportSize({ width: 1440, height: 900 });
  await button(page, "Undo").click();
  await expect(page.locator(".final")).toContainText("$967");
  expect((await ledger(page)).transactions).toEqual(initial.transactions);
});

test("automatic renewal rates are opt-in, deferred until confirmation and shared across a schedule", async ({
  page,
}) => {
  const requests: unknown[] = [];
  await page.route("**/api/rates", (route) => {
    const payload = route.request().postDataJSON();
    requests.push(payload);
    const pair = payload.requests[0];
    return route.fulfill({
      json: {
        quotes: [
          { ...pair, rate: "1.2", observed: pair.date, source: "Frankfurter" },
        ],
      },
    });
  });
  await page
    .locator(".inspector")
    .getByRole("switch", { name: "Automatic rates" })
    .click();
  await switchTool(page, "Subscriptions");
  await newSchedule(page);
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox", { name: "Bill type" }).click();
  await page.getByRole("option", { name: "Subscription", exact: true }).click();
  await button(page, "Preview schedule").click();
  await expect(dialog).toContainText("Automatic rates");
  expect(requests).toEqual([]);
  await button(page, "Confirm schedule").click();
  await expect(page.locator(".final")).toContainText("$886");
  expect(requests).toEqual([
    { requests: [{ base: "EUR", quote: "USD", date: expect.any(String) }] },
  ]);
  await page.reload();
  await expect(button(page, "Skip Electricity in this scenario")).toHaveCount(
    3,
  );
  await button(page, "Skip Electricity in this scenario").first().click();
  await expect(page.locator(".final")).toContainText("$913");
  await expect(button(page, "Feb 28, 2099 · 1 charge")).toBeVisible();
});
