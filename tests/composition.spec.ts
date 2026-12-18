import { expect, test, type Page } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
import { chartLabels, chartOptions, keys } from "../src/lib/dashboard-catalog";

const example = `root = Decision([verdict, board])
verdict = VerdictBanner("purchase")
board = Dashboard([filters, totals, compare, detail, changes])
filters = FilterBar(["period", "status"])
totals = Row([a, b, c])
a = Metric("closing")
b = Metric("lowest")
c = Metric("expenses")
compare = Grid([d, e])
d = Chart("balances", "area")
e = Chart("categories", "donut")
detail = Section("cashflow", [breakdown])
breakdown = Chart("bridge", "waterfall")
changes = Form(["price", "invoiceDate", "advance"])`;
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
async function ask(page: Page, message: string) {
  await page.getByLabel("Ask a follow-up").fill(message);
  await button(page, "Ask").click();
}
const frame = (content: string) =>
  "data: " +
  JSON.stringify({ choices: [{ delta: { content } }] }) +
  "\n\ndata: [DONE]\n\n";
const store = (page: Page) =>
  page.evaluate(
    () => JSON.parse(localStorage.getItem("what-if.demo.v1")!).Studio,
  );
async function setup(page: Page, programs: string[]) {
  const requests: Record<string, unknown>[] = [];
  await page.route("**/api/generate", (route) => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({
      contentType: "text/event-stream",
      body: frame(programs.shift() ?? "invalid"),
    });
  });
  await page.goto("/");
  await expect(page.locator("article.finance")).toHaveAttribute(
    "data-layout-phase",
    "ready",
  );
  return requests;
}

for (const width of [390, 1440]) {
  for (const theme of ["light", "dark"]) {
    test(
      "composable dashboard " + width + " " + theme,
      async ({ page }, info) => {
        await page.setViewportSize({
          width,
          height: width === 390 ? 844 : 900,
        });
        await page.addInitScript(
          (t) =>
            localStorage.setItem(
              "what-if.preferences.v1",
              JSON.stringify({ theme: t }),
            ),
          theme,
        );
        const errors: string[] = [];
        page.on("pageerror", (e) => errors.push(e.message));
        const requests = await setup(page, [example]);
        await ask(
          page,
          "Compare my spending and cash flow in an interactive dashboard.",
        );
        const dashboard = page.locator("[data-slot=dashboard]");
        await expect(dashboard.locator("[data-chart]")).toHaveCount(3);
        const balances = dashboard.locator('[data-series="balances"]');
        await expect(
          balances.locator('line[data-series="reserve"]'),
        ).toHaveCount(1);
        await expect(balances).toContainText("Reserve $800");
        await expect(dashboard.locator("[data-metric=closing]")).toContainText(
          "$3,000",
        );
        await expect(dashboard.locator("form")).toHaveCount(1);
        await page.screenshot({
          path: info.outputPath("overview.png"),
          animations: "disabled",
        });
        const slider = page.getByRole("slider", {
          name: "Inspect chart values",
        });
        await slider.press("Home");
        await slider.press("ArrowRight");
        await expect(slider).toHaveAttribute("aria-valuenow", "2");
        const issues = (
          await new AxeBuilder({ page }).analyze()
        ).violations.filter(
          (v) => v.impact === "serious" || v.impact === "critical",
        );
        expect
          .soft(
            issues.flatMap((v) =>
              v.nodes.map((n) => [v.id, n.target, n.failureSummary]),
            ),
          )
          .toEqual([]);
        await button(page, "Period · Full period").click();
        await page.getByRole("menuitemradio", { name: "First half" }).click();
        await expect(button(page, "Reset dashboard filters")).toBeVisible();
        await button(page, "Reset dashboard filters").click();
        await button(page, "Spending by category · Donut").click();
        await page
          .getByRole("menuitemradio", { name: "Table", exact: true })
          .click();
        await expect(
          dashboard.locator('[data-series="categories"] [data-chart="table"]'),
        ).toBeVisible();
        await page.reload();
        await expect(
          page.locator('[data-series="categories"] [data-chart="table"]'),
        ).toBeVisible();
        await expect(dashboard.getByRole("form")).toBeVisible();
        const form = dashboard.getByRole("form");
        await form
          .getByLabel("Invoice date", { exact: true })
          .fill("2027-03-19");
        await form.getByLabel("Purchase price", { exact: true }).fill("163500");
        await form.getByLabel("Advance amount", { exact: true }).fill("900");
        await expect(form).toContainText("$800");
        const original = await store(page);
        expect(original.tools[0].plan.invoice).toBe(5);
        await form.scrollIntoViewIfNeeded();
        await page.screenshot({
          path: info.outputPath("scenario.png"),
          animations: "disabled",
        });
        await button(page, "Apply to scenario").click();
        await expect(dashboard.locator("[data-metric=lowest]")).toContainText(
          "$800",
        );
        await expect
          .poll(async () => (await store(page)).tools[0].plan.invoice)
          .toBe(19);
        expect((await store(page)).ledger).toEqual(original.ledger);
        expect(requests).toHaveLength(1);
        expect(errors).toEqual([]);
        expect(
          await dashboard.evaluate(
            (el) => el.scrollWidth <= el.clientWidth + 1,
          ),
        ).toBeTruthy();
      },
    );
  }
}

test("nested model edit keeps its sibling and invalid input leaves the last result", async ({
  page,
}) => {
  const requests = await setup(page, [
    example,
    'e = Chart("categories", "treemap")',
    'a = Metric("500")',
  ]);
  await ask(page, "Build a dashboard with charts and a form");
  await expect(page.locator('[data-chart="donut"]')).toBeVisible();
  await ask(page, "Switch the donut to a treemap");
  await expect(page.locator('[data-chart="treemap"]')).toBeVisible();
  await expect(page.locator('[data-chart="area"]')).toBeVisible();
  expect(requests[1].previous).toBe(example);
  await ask(page, "Add a third metric");
  await expect(page.getByText(/failed validation/)).toBeVisible();
  await expect(page.locator('[data-chart="treemap"]')).toBeVisible();
  await button(page, "View layout").click();
  await expect(page.getByRole("dialog")).toContainText(
    'Chart("categories", "treemap")',
  );
});

test("Compose dashboard keeps a short prompt in dashboard mode, including on retry", async ({
  page,
}) => {
  const requests = await setup(page, [
    'root = Decision([verdict, chart])\nverdict = VerdictBanner("purchase")\nchart = CashTimeline("invoice")',
    example,
  ]);
  const before = await store(page);
  await button(page, "Composer actions").click();
  await page.getByRole("menuitem", { name: "Compose dashboard" }).click();
  await button(page, "Spending").click();
  const input = page.getByLabel("Dashboard request");
  await expect(input).toHaveValue(/treemap/);
  await input.fill("Move the invoice to March 19");
  await button(page, "Generate dashboard").click();
  await expect(
    page.getByText(/provider returned a standard view/),
  ).toBeVisible();
  expect(await store(page)).toEqual(before);
  await button(page, "Retry").click();
  await expect(page.locator("[data-slot=dashboard]")).toBeVisible();
  expect(requests.map((r) => r.dashboardOnly)).toEqual([true, true]);
  expect((await store(page)).tools[0].plan).toEqual(before.tools[0].plan);
  await expect(
    page.getByText("Add a scenario form", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByText("Show spending as a treemap", { exact: true }),
  ).toBeVisible();
});

test("every catalog view renders from a nested layout on a narrow screen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const views = keys(chartLabels);
  const rows = Array.from(
    { length: Math.ceil(views.length / 4) },
    (_, i) => "g" + i,
  );
  const code = [
    "root = Decision([verdict, board])",
    'verdict = VerdictBanner("purchase")',
    "board = Dashboard([" + rows.join(", ") + "])",
    ...rows.map(
      (id, i) =>
        id +
        " = Grid([" +
        views
          .slice(i * 4, i * 4 + 4)
          .map((_, j) => "v" + (i * 4 + j))
          .join(", ") +
        "])",
    ),
    ...views.map((kind, i) => {
      const dataset = keys(chartOptions).find((k) =>
        chartOptions[k].includes(kind),
      );
      return "v" + i + ' = Chart("' + dataset + '", "' + kind + '")';
    }),
  ].join("\n");
  await setup(page, [code]);
  await ask(page, "Compose a dashboard with every chart");
  const board = page.locator("[data-slot=dashboard]");
  const charts = board.locator("[data-chart]");
  await expect(charts).toHaveCount(views.length);
  expect(
    await charts.evaluateAll((nodes) =>
      nodes.map((n) => n.getAttribute("data-chart")),
    ),
  ).toEqual(views);
  expect(
    await board.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBeTruthy();
  expect(errors).toEqual([]);
});
