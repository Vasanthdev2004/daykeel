import { expect, test, type Page } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
import { validate } from "../src/lib/layout-language";

const program = [
  "root = Decision([verdict, board])",
  'verdict = VerdictBanner("purchase")',
  "board = Dashboard([a, b, c])",
  "a = Row([d, e])",
  'd = Metric("income")',
  'e = Metric("expenses")',
  'b = Chart("accounts", "comparison")',
  'c = Form(["price", "purchaseDate", "payment", "payDate", "advance", "skipRenewals"])',
].join("\n");
const patch = [
  "root = Decision([verdict, board])",
  'b = Chart("balances", "area")',
  'd = Metric("closing")',
].join("\n");
const initial = "Compare accounts and add a scenario form";
const followup =
  "Replace accounts with a balance area chart and show the closing balance";
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const state = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("what-if.demo.v1")!));
const pair = { base: "EUR", quote: "USD", date: "2025-03-16" };

async function open(page: Page) {
  const requests: Record<string, unknown>[] = [];
  const rates: unknown[] = [];
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/api/rates", (route) => {
    rates.push(route.request().postDataJSON());
    return route.fulfill({
      json: {
        quotes: [
          {
            ...pair,
            source: "Frankfurter",
            observed: "2025-03-14",
            rate: "1.2",
          },
        ],
      },
    });
  });
  await page.route("**/api/generate", (route) => {
    requests.push(route.request().postDataJSON());
    const code = requests.length === 1 ? program : patch;
    const events = code
      .split("\n")
      .map(
        (line) =>
          "data: " +
          JSON.stringify({ choices: [{ delta: { content: line + "\n" } }] }) +
          "\n\n",
      );
    return route.fulfill({
      contentType: "text/event-stream",
      body: events.join("") + "data: [DONE]\n\n",
    });
  });
  await page.goto("/");
  const surface = page.locator("article.finance");
  await expect(surface).toHaveAttribute("data-layout-phase", "ready");
  const board = surface.locator('[data-slot="dashboard"]');
  const form = board.getByRole("form", { name: "Scenario controls" });
  async function ask(question: string) {
    await page.getByLabel("Ask a follow-up").fill(question);
    await button(page, "Ask").click();
    await expect(
      board.locator(
        question === initial
          ? '[data-series="accounts"]'
          : '[data-chart="area"]',
      ),
    ).toBeVisible();
    await expect(surface).toHaveAttribute("data-layout-phase", "ready");
    await expect(form).toBeVisible();
  }
  return { board, form, ask, requests, rates, errors };
}

test("Personal forms preview and reset locally, commit one scenario and edit the layout without disclosing account data", async ({
  page,
}, info) => {
  const { board, form, ask, requests, rates, errors } = await open(page);
  await button(page, "Import CSV").click();
  await button(page, "Try sample CSV").click();
  await button(page, "Import 5 transactions").click();
  await expect(page.locator(".final")).toContainText("$2,780");

  await button(page, "Accounts and transfers").click();
  const accounts = page.getByRole("dialog", { name: "Accounts and transfers" });
  await accounts.getByRole("button", { name: "Add account" }).click();
  await accounts.getByLabel("Account name").fill("Studio vault");
  await accounts.getByRole("button", { name: "Currency · USD" }).click();
  await page.getByLabel("Search currencies").fill("EUR");
  await page.getByRole("option", { name: "EUR", exact: true }).click();
  await accounts.getByLabel("Opening balance").fill("481.37");
  await accounts.getByLabel("Reserve").fill("120");
  await button(page, "Create account").click();
  await expect(
    accounts.getByRole("button", { name: /Studio vault/ }),
  ).toBeVisible();
  await accounts.getByRole("button", { name: /Main account/ }).click();
  await expect(page.locator(".final")).toContainText("$2,780");
  await ask(initial);
  const before = await state(page);
  const income = board.locator('[data-metric="income"]');
  const expenses = board.locator('[data-metric="expenses"]');
  const comparison = board.locator('[data-series="accounts"]');
  const balances = comparison.getByRole("table");
  await expect(income).toContainText("$5,800");
  await expect(expenses).toContainText("$3,020");
  await expect(
    balances.getByRole("row").filter({ hasText: "Studio vault" }),
  ).toContainText("€481.37");
  await expect(comparison).toContainText(
    "Each balance is in its account currency.",
  );
  await page.screenshot({
    path: info.outputPath("account-currencies.png"),
    animations: "disabled",
  });
  const apply = form.getByRole("button", { name: "Apply to scenario" });
  const price = form.getByLabel("Purchase price");
  await price.fill("600");
  await expect(form).toContainText("$2,180");
  await form.getByRole("button", { name: "Reset" }).press("Enter");
  await expect(price).toHaveValue("0");
  await expect(apply).toBeDisabled();
  await price.fill("600");
  await form.getByLabel("Purchase date").fill("2027-03-06");
  await form.getByLabel("Payment date").fill("2027-03-19");
  await form.getByLabel("Advance amount").fill("500");
  await form.getByLabel("Advance date").fill("2027-03-19");
  await expect(form.getByRole("alert")).toContainText(
    "before the remaining payment",
  );
  await expect(apply).toBeDisabled();
  await form.getByLabel("Advance date").fill("2027-03-11");
  await form
    .getByRole("checkbox", { name: /Skip Software renewal/ })
    .press("Space");
  await expect(form).toContainText("$350 below reserve");
  await expect(form).toContainText("$2,400");
  await expect(expenses).toContainText("$3,020");
  expect(await state(page)).toEqual(before);
  await apply.scrollIntoViewIfNeeded();
  await expect(apply).toBeInViewport({ ratio: 1 });
  await page.screenshot({
    path: info.outputPath("scenario-preview.png"),
    animations: "disabled",
  });
  await apply.press("Enter");
  await expect(expenses).toContainText("$3,400");
  await expect(
    balances.getByRole("row").filter({ hasText: "Main account" }),
  ).toContainText("$2,400");
  await expect(
    balances.getByRole("row").filter({ hasText: "Studio vault" }),
  ).toContainText("€481.37");
  await expect(apply).toBeDisabled();
  expect(requests).toHaveLength(1);
  await ask(followup);
  await expect(board.locator('[data-metric="closing"]')).toContainText(
    "$2,400",
  );
  await expect(price).toHaveValue("600");
  await expect(form.getByLabel("Advance amount")).toHaveValue("500");
  await expect(
    form.getByRole("checkbox", { name: /Skip Software renewal/ }),
  ).toBeChecked();
  await page.reload();
  await expect(board.locator('[data-chart="area"]')).toBeVisible();
  await expect(price).toHaveValue("600");
  const after = await state(page);
  expect(after.Personal.ledger).toEqual(before.Personal.ledger);
  expect(after.otherAccounts).toEqual(before.otherAccounts);
  expect(after.Studio).toEqual(before.Studio);
  expect(after.Household).toEqual(before.Household);
  const selection = { provider: expect.any(String), model: expect.any(String) };
  expect(requests).toEqual([
    { account: "personal", question: initial, selection },
    {
      account: "personal",
      question: followup,
      selection,
      previous: validate(program),
    },
  ]);
  expect(JSON.stringify(requests)).not.toMatch(
    /Studio vault|481\.37|Software renewal|Client invoice|2027-03|600|500/,
  );
  expect(rates).toEqual([]);
  expect(errors).toEqual([]);
});

test("a missing rate blocks generated metrics, account chart and Apply until the phone user fetches a quote", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { board, form, ask, requests, rates, errors } = await open(page);
  await button(page, "Composer actions").press("Enter");
  await page.getByRole("menuitem", { name: "Import CSV" }).press("Enter");
  await page.locator("input[type=file]").setInputFiles({
    name: "private-accounts.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      [
        "Date,Description,Amount,Currency,Kind,Status",
        "2025-03-01,Private deposit,1000,USD,income,settled",
        "2025-03-16,Private invoice,500,EUR,invoice,planned",
        "2025-03-25,Private renewal,-45.55,USD,subscription,planned",
      ].join("\n"),
    ),
  });
  await button(page, "Import 3 transactions").press("Enter");
  await expect(page.locator(".verdict")).toContainText("Rate needed");
  await ask(initial);
  const series = board.locator('[data-series="accounts"]');
  await expect(series).toContainText("Rate needed for Private invoice");
  await expect(series.locator("[data-chart]")).toHaveCount(0);
  await expect(board.locator('[data-metric="income"]')).toContainText(
    "Rate needed",
  );
  await form.getByLabel("Purchase price").fill("81.24");
  const apply = form.getByRole("button", { name: "Apply to scenario" });
  await expect(apply).toBeDisabled();
  await expect(form.getByRole("status")).toContainText("Private invoice");
  expect(rates).toEqual([]);
  await button(page, "Edit assumptions").click();
  await button(page, "Fetch rates").click();
  await expect(series.locator('[data-chart="comparison"]')).toBeAttached();
  await button(page, "Close inspector").click();
  await expect(board.locator('[data-metric="income"]')).toContainText("$1,600");
  await expect(board.locator('[data-metric="expenses"]')).toContainText(
    "$45.55",
  );
  await expect(form.getByLabel("Purchase price")).toHaveValue("0");
  await series.scrollIntoViewIfNeeded();
  await expect(series).toBeInViewport({ ratio: 1 });
  await page.screenshot({
    path: info.outputPath("account-chart-phone.png"),
    animations: "disabled",
  });
  await form.getByLabel("Purchase price").fill("81.24");
  await expect(form).toContainText("$1,473.21");
  await expect(apply).toBeEnabled();
  await apply.scrollIntoViewIfNeeded();
  await expect(apply).toBeInViewport({ ratio: 1 });
  await page.screenshot({
    path: info.outputPath("personal-phone.png"),
    animations: "disabled",
  });
  expect(
    await board.evaluate((el) =>
      Array.from(el.querySelectorAll("input,button,[data-chart]"))
        .filter((control) => {
          const rect = control.getBoundingClientRect();
          return rect.left < -1 || rect.right > window.innerWidth + 1;
        })
        .map((c) => c.outerHTML.slice(0, 100)),
    ),
  ).toEqual([]);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(
    violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .flatMap((v) => v.nodes.map((n) => [v.id, n.target, n.failureSummary])),
  ).toEqual([]);
  await apply.click();
  await expect(series).toContainText("$1,473.21");
  expect(rates).toEqual([{ requests: [pair] }]);
  expect(requests).toHaveLength(1);
  expect(JSON.stringify(requests)).not.toMatch(
    /Private|2025-03|81\.24|45\.55|500/,
  );
  expect(errors).toEqual([]);
});
