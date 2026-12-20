import { expect, test, type Page } from "@playwright/test";
import { androidViewBack } from "../src/lib/mobile-back";

test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

const tab = (page: Page, id: string) =>
  page.locator(`[data-mobile-tab="${id}"]`);

// The native bridge minimizes the app only when this dispatch returns true.
const shouldMinimize = (page: Page) =>
  page.evaluate(
    (name) => window.dispatchEvent(new Event(name, { cancelable: true })),
    androidViewBack,
  );

test("Android Back follows the phone's screens and keeps the typed question", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem("daykeel.start-view.v1", "today"),
  );
  await page.goto("/");
  await expect(page.locator("[data-today]")).toBeVisible();
  const historyLength = await page.evaluate(() => window.history.length);
  await tab(page, "plan").tap();
  await tab(page, "calendar").tap();
  await tab(page, "ask").tap();
  const field = page.getByLabel("Message Daykeel");
  await expect(field).toBeVisible();
  await expect(field).not.toBeFocused();
  await field.fill("Which bills are next?");
  expect(await shouldMinimize(page)).toBe(false);
  await expect(page.locator("[data-calendar]")).toBeVisible();
  expect(await shouldMinimize(page)).toBe(false);
  await expect(page.getByLabel("Ask a follow-up")).toHaveValue(
    "Which bills are next?",
  );
  expect(await shouldMinimize(page)).toBe(false);
  await expect(page.locator("[data-today]")).toBeVisible();
  expect(await shouldMinimize(page)).toBe(true);
  expect(await page.evaluate(() => window.history.length)).toBe(historyLength);
});

test("tools return to Today and repeated tab taps cannot trap Back", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("article.finance")).toBeVisible();
  await page.keyboard.press("Control+k");
  const commands = page.getByLabel("Search commands");
  await commands.fill("Stress test");
  await commands.press("Enter");
  await expect(page.locator('[data-today-tool="stress"]')).toBeVisible();
  expect(await shouldMinimize(page)).toBe(false);
  await expect(page.locator("[data-today]")).toBeVisible();
  await page
    .getByRole("button", { name: "Financial replay", exact: true })
    .tap();
  await expect(page.locator('[data-today-tool="replay"]')).toBeVisible();
  expect(await shouldMinimize(page)).toBe(false);
  await expect(page.locator("[data-today]")).toBeVisible();
  await tab(page, "calendar").tap();
  await tab(page, "today").tap();
  await tab(page, "today").tap();
  expect(await shouldMinimize(page)).toBe(false);
  await expect(page.locator("article.finance")).toBeVisible();
  expect(await shouldMinimize(page)).toBe(true);
});

test("switching workspaces drops the previous Android navigation trail", async ({
  page,
}) => {
  await page.goto("/");
  await tab(page, "calendar").tap();
  await tab(page, "ask").tap();
  await page.keyboard.press("Control+k");
  const commands = page.getByLabel("Search commands");
  await commands.fill("Open Personal ledger");
  await commands.press("Enter");
  await expect(page.getByText("Start your personal ledger")).toBeVisible();
  expect(await shouldMinimize(page)).toBe(true);
  await tab(page, "ask").tap();
  await tab(page, "calendar").tap();
  expect(await shouldMinimize(page)).toBe(false);
  await expect(page.locator("[data-finance-chat]")).toBeVisible();
  expect(await shouldMinimize(page)).toBe(false);
  await expect(page.getByText("Start your personal ledger")).toBeVisible();
  expect(await shouldMinimize(page)).toBe(true);
});

test("desktop Ask keeps automatic focus and Escape does not change views", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page
    .locator("header")
    .getByRole("button", { name: "Ask Daykeel", exact: true })
    .click();
  const field = page.getByLabel("Message Daykeel");
  await expect(field).toBeFocused();
  await field.press("Escape");
  await expect(page.locator("[data-finance-chat]")).toBeVisible();
});
