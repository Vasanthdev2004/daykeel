import { test, expect } from "@playwright/test";

test("local component examples use the shared controls without editing preferences", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/ui");
  await expect(
    page.getByRole("heading", { name: "Daykeel components" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "secondary", exact: true }).click();
  await page.getByRole("combobox", { name: "Button size" }).click();
  await page.getByRole("option", { name: "xs", exact: true }).click();
  await page.getByRole("button", { name: "Copy JSX" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Copied" }),
  ).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
    'variant="secondary" size="xs"',
  );
  await page
    .getByRole("textbox", { name: "Card title" })
    .fill("Custom preview");
  await expect(
    page.getByRole("heading", { name: "Custom preview" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Example actions" }).click();
  await page.getByRole("menuitem", { name: "Reset card" }).click();
  await expect(
    page.getByRole("heading", { name: "Cash timeline" }),
  ).toBeVisible();
  await page.screenshot({ path: "test-results/gallery.png", fullPage: true });
  const slider = page.getByRole("slider", { name: "Preview invoice date" });
  await slider.press("Home");
  await expect(page.getByRole("article")).toContainText("March 7 · $5,800");
  await page.getByRole("button", { name: "Reset invoice date" }).click();
  await expect(page.getByRole("article")).toContainText("March 7 · $2,500");
  await page.getByRole("checkbox", { name: "Include original plan" }).click();
  await page.getByRole("radio", { name: "Daily balances" }).click();
  await expect(
    page.getByRole("columnheader", { name: "Original" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Toggle preview theme" }).click();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  expect(
    await page.evaluate(() => localStorage.getItem("what-if.preferences.v1")),
  ).toBeNull();
});
