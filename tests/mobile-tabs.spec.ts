import { test, expect, type Page } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";

const tabs = (p: Page) => p.getByRole("navigation", { name: "Sections" });
const tab = (p: Page, id: string) => p.locator(`[data-mobile-tab='${id}']`);

test("tablet gives the decision a full title and opens assumptions on demand", async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 1024, height: 768 });
  await p.goto("/");
  const title = p.getByRole("button", {
    name: "Decision actions for Camera purchase",
  });
  await expect(title).toBeVisible();
  expect(
    await title.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await p.getByRole("button", { name: "Show inspector" }).click();
  await expect(
    p.getByRole("dialog", { name: "Workspace panel" }),
  ).toBeVisible();
  await p.getByRole("button", { name: "Close inspector" }).click();
  await expect(title).toBeVisible();
});

test.describe("compact screens", () => {
  test.use({ hasTouch: true, storageState: { cookies: [], origins: [] } });
  test("tab controls work with touch and the decision sheet scrolls in landscape", async ({
    page: p,
  }) => {
    await p.setViewportSize({ width: 539, height: 390 });
    await p.goto("/");
    await expect(tab(p, "today")).toHaveAttribute("aria-current", "page");
    await tab(p, "calendar").tap();
    await expect(p.locator("[data-calendar]")).toBeVisible();
    await tab(p, "today").tap();
    await p
      .getByRole("button", { name: "Financial replay", exact: true })
      .tap();
    await expect(p.locator("[data-today-tool]")).toBeVisible();
    await tab(p, "today").tap();
    await expect(p.locator("[data-today]")).toBeVisible();
    await tab(p, "decisions").tap();
    const sheet = p.getByRole("dialog", { name: "Decisions" });
    await sheet
      .locator("[data-sidebar='menu-button']")
      .filter({ hasText: "Late payment" })
      .first()
      .tap();
    await expect(p.getByLabel("Decision breadcrumb")).toContainText(
      "Late payment",
    );
    await expect(tab(p, "plan")).toHaveAttribute("aria-current", "page");
  });
});

test("a phone moves between views with the tab bar", async ({ page: p }) => {
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.setViewportSize({ width: 390, height: 844 });
  await p.addInitScript(() =>
    localStorage.setItem("daykeel.start-view.v1", "today"),
  );
  await p.goto("/");
  await expect(p.locator("[data-today]")).toBeVisible();
  await expect(tabs(p)).toBeVisible();
  await expect(tab(p, "today")).toHaveAttribute("aria-current", "page");
  // Today and Calendar give the composer's room to the content.
  await expect(p.getByLabel("Message Daykeel")).toBeHidden();
  // A workspace view should not offer actions for the last open plan.
  const header = p.locator("[data-work-header]");
  await expect(header.getByRole("heading")).toHaveText("Today");
  await expect(
    header.getByRole("button", { name: /Decision actions for/ }),
  ).toHaveCount(0);
  await expect(
    header.getByRole("button", { name: "Show inspector" }),
  ).toHaveCount(0);
  await expect(p.getByRole("button", { name: "Show sidebar" })).toBeHidden();
  await expect(
    p.locator("header").getByRole("button", { name: "Ask Daykeel" }),
  ).toBeHidden();

  await tab(p, "calendar").click();
  await expect(header.getByRole("heading")).toHaveText("Calendar");
  await expect(header).not.toContainText("Camera purchase");
  await expect(p.locator("[data-calendar]")).toBeVisible();
  await expect(tab(p, "calendar")).toHaveAttribute("aria-current", "page");
  // The month's items follow the grid, each opening its day.
  await expect(p.locator("[data-calendar-agenda] button")).toHaveText([
    /Client invoice/,
    /Camera purchase/,
    /Rent/,
  ]);

  await tabs(p).getByRole("button", { name: "Ask Daykeel" }).click();
  await expect(p.locator("[data-finance-chat]")).toBeVisible();
  await expect(header.getByRole("heading")).toHaveText("Ask Daykeel");
  await expect(header).not.toContainText("Camera purchase");
  await expect(tab(p, "ask")).toHaveAttribute("aria-current", "page");
  await expect(p.getByLabel("Message Daykeel")).toBeVisible();

  await tab(p, "plan").click();
  await expect(
    header.getByRole("button", {
      name: "Decision actions for Camera purchase",
    }),
  ).toBeVisible();
  await expect(
    header.locator("[data-work-actions] button:visible"),
  ).toHaveCount(2);
  await expect(p.locator("[data-finance-chat]")).toHaveCount(0);
  await expect(p.locator("article.finance")).toBeVisible();
  await expect(tab(p, "plan")).toHaveAttribute("aria-current", "page");
  await expect(p.getByLabel("Ask a follow-up")).toBeVisible();

  // Decisions opens the decision list without the views the tabs hold.
  await tab(p, "decisions").click();
  const list = p.getByRole("dialog", { name: "Decisions", exact: true });
  await expect(list).toHaveCSS("width", "390px");
  await expect(
    list.getByRole("button", { name: "Search decisions" }),
  ).toBeInViewport();
  await expect(
    list.getByRole("button", { name: "New decision" }),
  ).toBeInViewport();
  expect(
    (await list.locator("[data-sidebar-row]").first().boundingBox())!.y,
  ).toBeLessThan(160);
  const sheet = p.locator("[data-sidebar='menu-button']");
  await expect(sheet.filter({ hasText: "Late payment" })).toBeVisible();
  await expect(sheet.filter({ hasText: "Calendar" })).toBeHidden();
  await sheet.filter({ hasText: "Late payment" }).first().click();
  await expect(p.getByLabel("Decision breadcrumb")).toContainText(
    "Late payment",
  );
  await expect(tab(p, "plan")).toHaveAttribute("aria-current", "page");

  expect(await p.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(
    390,
  );
  const scan = await new AxeBuilder({ page: p })
    .include("[data-mobile-tabs]")
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();
  expect(scan.violations.map((v) => v.id)).toEqual([]);
  expect(errors).toEqual([]);
});

test("a wide screen keeps the sidebar and has no tab bar", async ({
  page: p,
}) => {
  await p.goto("/");
  await expect(p.locator("article.finance")).toBeVisible();
  await expect(tabs(p)).toBeHidden();
  await expect(p.getByLabel("Ask a follow-up")).toBeVisible();
});
