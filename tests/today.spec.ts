import { test, expect, type Page } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";

// The other suites start on the plan (playwright.config.ts). These start as a
// first visit does, on Today.
test.use({ storageState: { cookies: [], origins: [] } });

const frame = (content: string) =>
  "data: " + JSON.stringify({ choices: [{ delta: { content } }] }) + "\n\n";
const reply = {
  contentType: "text/event-stream",
  body:
    frame('{"tools":["cashflow"]}\nCheck the low point first.') +
    "data: [DONE]\n\n",
};
const today = (p: Page) => p.locator("[data-today]");
const sidebar = (p: Page, name: string) =>
  p.locator("[data-sidebar='menu-button']").filter({ hasText: name }).first();
const snapshot = (p: Page) =>
  p.evaluate(() => localStorage.getItem("what-if.demo.v1"));

test("Today aligns amounts when metric labels wrap on a narrow phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/");
  const values = page.locator(
    "[data-today-board] [data-metric] > .tabular-nums",
  );
  await expect(values).toHaveCount(3);
  await page.evaluate(() => document.fonts.ready);
  const tops = await values.evaluateAll((items) =>
    items.map((el) => el.getBoundingClientRect().top),
  );
  expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(1);
});

test("Today chart changes are local to the displayed dashboard", async ({
  page: p,
}) => {
  await p.goto("/");
  const board = p.locator("[data-today-board]");
  await expect(
    board.locator('[data-series="balances"] [data-chart="area"]'),
  ).toBeVisible();
  const before = await snapshot(p);
  await board.getByRole("button", { name: "Balance over time · Area" }).click();
  await p.getByRole("menuitemradio", { name: "Line", exact: true }).click();
  await expect(
    board.locator('[data-series="balances"] [data-chart="line"]'),
  ).toBeVisible();
  await board.getByRole("button", { name: "View layout" }).click();
  const code = p.getByRole("dialog", { name: "Layout program" }).locator("pre");
  await expect(code).toContainText("root = Dashboard(");
  await expect(code).toContainText('Chart("balances", "line")');
  await p.keyboard.press("Escape");
  await p.getByRole("button", { name: "Open the plan" }).click();
  await expect(p.locator(".verdict")).toBeVisible();
  expect(await snapshot(p)).toBe(before);
});

test("Daykeel opens on Today with the plan at a glance", async ({
  page: p,
}) => {
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto("/");
  await expect(today(p)).toBeVisible();
  await expect(sidebar(p, "Today")).toHaveAttribute("data-active", "true");
  // The Studio sample's open decision, as of its first day.
  await expect(today(p)).toContainText("Today Monday 1 March");
  await expect(p.locator("[data-today-cash]")).toContainText("$2,500");
  const status = p.locator("[data-today-status]");
  await expect(status).toHaveAttribute("data-today-status", "holds");
  await expect(status).toContainText("Your $800 reserve holds.");
  // The board is an OpenUI program drawn by the decision catalog.
  const board = p.locator("[data-today-board]");
  await expect(board).toContainText("Lowest balance");
  await expect(board).toContainText("Closing balance");
  await expect(board).toContainText("Balance over time");
  // The next 30 days, each row opening its day.
  const rows = p.locator("[data-today-upcoming] li button");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("Client invoice");
  await expect(rows.nth(1)).toContainText("Camera purchase");
  await expect(rows.nth(2)).toContainText("Rent");
  await expect(
    p.getByRole("group", { name: "Questions to ask" }).getByRole("button"),
  ).toHaveText([
    "When do I run lowest?",
    "Where does my money go?",
    "Which renewals are coming?",
    "How much can I spend?",
  ]);
  const scan = await new AxeBuilder({ page: p })
    .include("[data-today]")
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();
  expect(scan.violations.map((v) => v.id)).toEqual([]);
  // Opening a decision shows its plan; Today is one click away.
  await p.getByRole("button", { name: "Open the plan" }).click();
  await expect(today(p)).toHaveCount(0);
  await sidebar(p, "Today").click();
  await expect(today(p)).toBeVisible();
  expect(errors).toEqual([]);
});

test("a fix on Today opens the approval card and changes the plan only when approved", async ({
  page: p,
}) => {
  await p.goto("/");
  await expect(today(p)).toBeVisible();
  await sidebar(p, "Late payment").click();
  await expect(today(p)).toHaveCount(0);
  await sidebar(p, "Today").click();
  const status = p.locator("[data-today-status]");
  await expect(status).toHaveAttribute("data-today-status", "short");
  await expect(status).toContainText("You run short on Mar 12.");
  await expect(status).toContainText("−$300 on Mar 12, $1,100 below");
  await expect(p.locator("[data-what-if]")).toBeVisible();
  const before = await snapshot(p);
  const steps = p.getByRole("group", { name: "Suggested changes" });
  await steps.getByRole("button", { name: "Buy on Mar 20 instead" }).click();
  await expect(today(p)).toContainText("Test purchase budget");
  expect(await snapshot(p)).toBe(before);
  await p.getByRole("button", { name: "Approve change", exact: true }).click();
  await expect(status).toHaveAttribute("data-today-status", "holds");
  await expect(status).toContainText("Your $800 reserve holds.");
  const late = JSON.parse((await snapshot(p))!).Studio.tools.find(
    (d: { id: string }) => d.id === "timing",
  );
  expect(late.plan.purchase).toBe(20);
});

test("the composer on Today asks Daykeel, and Settings can open on the plan", async ({
  page: p,
}) => {
  let calls = 0;
  await p.route("**/api/agent", (route) => {
    calls++;
    return route.fulfill(reply);
  });
  await p.goto("/");
  await expect(today(p)).toBeVisible();
  await expect(p.getByText("Sends question + recent turns")).toBeVisible();
  await p
    .getByLabel("Message Daykeel")
    .fill("When does my balance get lowest?");
  await p.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(p.locator("[data-agent-turn]")).toHaveCount(1);
  await expect(today(p)).toHaveCount(0);
  expect(calls).toBe(1);
  // Settings: open on the plan instead.
  await p.getByRole("button", { name: "Settings", exact: true }).click();
  const open = p.getByRole("switch", { name: "Open on Today" });
  await expect(open).toBeChecked();
  await open.click();
  await expect(open).not.toBeChecked();
  await p.reload();
  await expect(p.locator("article.finance")).toBeVisible();
  await expect(today(p)).toHaveCount(0);
});
