import { test, expect, type Page } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";

const calendar = (p: Page) => p.locator("[data-calendar]");
const status = (p: Page) => p.locator("[data-calendar-status]");
const day = (p: Page, iso: string) => p.locator(`[data-calendar-day='${iso}']`);
const sidebar = (p: Page, name: string) =>
  p.locator("[data-sidebar='menu-button']").filter({ hasText: name }).first();
const movers = (p: Page) =>
  p.getByRole("group", { name: "Move on the calendar" });
const snapshot = (p: Page) =>
  p.evaluate(() => localStorage.getItem("what-if.demo.v1"));
const decision = async (p: Page, id: string) =>
  JSON.parse((await snapshot(p))!).Studio.tools.find(
    (d: { id: string }) => d.id === id,
  );

test("the calendar shows each day's balance and what lands on it", async ({
  page: p,
}) => {
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto("/");
  await expect(p.locator("article.finance")).toBeVisible();
  await sidebar(p, "Calendar").click();
  await expect(sidebar(p, "Calendar")).toHaveAttribute("data-active", "true");
  await expect(p.locator("[data-calendar-month]")).toHaveText("March 2027");
  await expect(status(p)).toHaveAttribute("data-calendar-status", "holds");
  await expect(status(p)).toContainText("Your $800 reserve holds all month.");
  // March 2027 starts on a Monday and ends on a Wednesday.
  await expect(p.locator("[data-calendar-day]")).toHaveCount(35);
  await expect(day(p, "2027-03-12")).toContainText("Rent");
  await expect(day(p, "2027-03-12")).toContainText("−$1,600");
  await expect(day(p, "2027-03-05")).toContainText("+$3,300");
  // The samples hold March only.
  await expect(
    p.getByRole("button", { name: "Previous month" }),
  ).toBeDisabled();
  await expect(p.getByRole("button", { name: "Next month" })).toBeDisabled();
  await expect(movers(p).getByRole("button")).toHaveText([
    "Camera purchase · Mar 8",
    "Client invoice · Mar 5",
  ]);
  const scan = await new AxeBuilder({ page: p })
    .include("[data-calendar]")
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();
  expect(scan.violations.map((v) => v.id)).toEqual([]);
  // Each day is a button that names its balance and what lands on it.
  await expect(
    p.getByRole("button", { name: "Mar 12, balance $3,000, Rent −$1,600" }),
  ).toBeEnabled();
  expect(errors).toEqual([]);
});

test("picking up the purchase lights every day and the drop opens the proposal", async ({
  page: p,
}) => {
  await p.goto("/");
  await sidebar(p, "Late payment").click();
  await sidebar(p, "Calendar").click();
  await expect(status(p)).toHaveAttribute("data-calendar-status", "short");
  await expect(status(p)).toContainText("7 days below your $800 reserve.");
  await expect(p.locator("[data-calendar-day][data-below]")).toHaveCount(7);
  // Below the reserve the payment can't be tested later: only the purchase moves.
  await expect(movers(p).getByRole("button")).toHaveText([
    "Camera purchase · Mar 8",
  ]);
  const before = await snapshot(p);
  await movers(p)
    .getByRole("button", { name: "Camera purchase · Mar 8" })
    .click();
  await expect(status(p)).toContainText("Choose a day for Camera purchase.");
  await expect(p.locator("[data-calendar-day][data-target]")).toHaveCount(31);
  await expect(day(p, "2027-03-20")).toHaveAttribute("data-target", "safe");
  await expect(day(p, "2027-03-10")).toHaveAttribute("data-target", "short");
  // The month redraws for the day under the pointer.
  await day(p, "2027-03-20").hover();
  await expect(status(p)).toContainText("Buy on Mar 20: your reserve holds.");
  await expect(status(p)).toHaveAttribute("data-calendar-status", "holds");
  await day(p, "2027-03-10").hover();
  await expect(status(p)).toContainText("Buy on Mar 10:");
  await expect(status(p)).toContainText("below your reserve.");
  // Escape puts it back.
  await p.keyboard.press("Escape");
  await expect(p.locator("[data-calendar-day][data-target]")).toHaveCount(0);
  // Drag it with the pointer.
  await day(p, "2027-03-08")
    .locator("button[draggable]")
    .dragTo(day(p, "2027-03-20"));
  await expect(calendar(p)).toContainText("Test purchase budget");
  expect(await snapshot(p)).toBe(before);
  await p.getByRole("button", { name: "Approve change", exact: true }).click();
  await expect(status(p)).toHaveAttribute("data-calendar-status", "holds");
  await expect(day(p, "2027-03-20")).toContainText("Camera purchase");
  await expect(day(p, "2027-03-08")).not.toContainText("Camera purchase");
  expect((await decision(p, "timing")).plan.purchase).toBe(20);
});

test("moving the payment later is a stress test that changes nothing", async ({
  page: p,
}) => {
  await p.goto("/");
  await expect(p.locator("article.finance")).toBeVisible();
  // Ctrl+K reaches the calendar too.
  await p.keyboard.press("Control+k");
  const input = p.getByLabel("Search commands");
  await input.fill("Calendar");
  await input.press("Enter");
  await expect(calendar(p)).toBeVisible();
  const before = await snapshot(p);
  await movers(p)
    .getByRole("button", { name: "Client invoice · Mar 5" })
    .click();
  await expect(status(p)).toContainText(
    "Choose a later day for Client invoice.",
  );
  await expect(status(p)).toContainText("This only tests the plan.");
  // Only later days.
  await expect(day(p, "2027-03-05")).not.toHaveAttribute("data-target", /./);
  await expect(day(p, "2027-03-06")).toHaveAttribute(
    "data-target",
    /safe|short/,
  );
  await p
    .getByRole("button", { name: /^If Client invoice lands Mar 19: lowest/ })
    .click();
  await expect(calendar(p)).toContainText("Stress test");
  await expect(calendar(p)).toContainText(
    "Preview only. Your plan stays as it is.",
  );
  await p.getByRole("button", { name: "Keep current plan" }).click();
  await expect(calendar(p)).not.toContainText("Stress test");
  expect(await snapshot(p)).toBe(before);
});

test("the calendar fits a phone and opens from Today", async ({ page: p }) => {
  await p.setViewportSize({ width: 390, height: 844 });
  await p.addInitScript(() =>
    localStorage.setItem("daykeel.start-view.v1", "today"),
  );
  await p.goto("/");
  await p.getByRole("button", { name: "Open the calendar" }).click();
  await expect(calendar(p)).toBeVisible();
  await expect(p.locator("[data-calendar-day]")).toHaveCount(35);
  expect(await p.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(
    390,
  );
  // Without a pointer to drag, picking up and tapping a day does the same.
  await movers(p)
    .getByRole("button", { name: "Camera purchase · Mar 8" })
    .click();
  await day(p, "2027-03-20").locator("> button").click();
  await expect(calendar(p)).toContainText("Test purchase budget");
});
