import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("phone settings keep category labels and search within 320px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  await page
    .getByRole("button", { name: "Open settings", exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: "Settings", exact: true });
  const button = (name: string) =>
    dialog.getByRole("button", { name, exact: true });
  const nav = dialog.getByRole("navigation", { name: "Settings categories" });
  const search = dialog.getByLabel("Search settings", { exact: true });
  await expect(dialog).toBeFocused();
  await page.keyboard.press("/");
  await expect(search).toBeFocused();
  await search.press("Escape");
  await expect(button("Find a setting")).toBeFocused();
  for (const label of [
    "General",
    "Providers",
    "Appearance",
    "Keyboard",
    "Data and privacy",
  ]) {
    await expect(
      nav.getByRole("button", { name: label, exact: true }),
    ).toBeInViewport({
      ratio: 1,
    });
    expect((await button(label).boundingBox())!.height).toBeGreaterThanOrEqual(
      56,
    );
  }
  await button("General").press("End");
  await expect(button("Data and privacy")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(
    dialog.getByRole("heading", { name: "Data on this device" }),
  ).toBeVisible();
  await expect(nav).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(button("Data and privacy")).toBeFocused();

  await page.keyboard.press("/");
  await expect(search).toBeFocused();
  await search.fill("no matching setting");
  await expect(dialog.getByText("No matching settings")).toBeVisible();
  await button("Clear search").click();
  await expect(button("Find a setting")).toBeFocused();

  await button("Find a setting").click();
  await search.fill("scheme");
  await expect(nav.getByRole("button")).toHaveCount(1);
  await expect(nav.getByRole("button")).toHaveAccessibleName(
    "Appearance Color scheme",
  );
  await search.press("Enter");
  await expect(
    dialog.getByRole("heading", { name: "Color scheme" }),
  ).toBeFocused();
  await expect(nav).toBeHidden();
  await expect(button("Close settings")).toBeInViewport({ ratio: 1 });
  await expect(
    dialog.getByRole("radiogroup", { name: "Appearance mode" }),
  ).toBeVisible();
  await expect(dialog.getByRole("combobox")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(search).toHaveValue("scheme");
  await expect(search).toBeInViewport({ ratio: 1 });
  await expect(nav.getByRole("button")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(button("Find a setting")).toBeFocused();
  await button("General").click();
  await expect(search).toBeHidden();
  await dialog.getByRole("combobox", { name: "Draft language" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox")).toBeHidden();
  await expect(button("Back to settings")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(button("General")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test.describe("touch settings", () => {
  test.use({ hasTouch: true });
  test("rotating a phone keeps the full-screen keyboard page and selected behavior", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await page
      .getByRole("button", { name: "Open settings", exact: true })
      .tap();
    const dialog = page.getByRole("dialog", { name: "Settings", exact: true });
    await dialog.getByRole("button", { name: "Keyboard", exact: true }).tap();
    await dialog.getByText("Insert new line", { exact: true }).tap();
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(dialog).toHaveCSS("width", "844px");
    await expect(dialog).toHaveCSS("height", "390px");
    await expect(
      dialog.getByRole("radio", { name: "Insert new line" }),
    ).toBeChecked();
    await dialog.getByRole("button", { name: "Back to settings" }).tap();
    await expect(
      dialog.getByRole("button", { name: "Keyboard", exact: true }),
    ).toBeFocused();
  });

  for (const [width, height] of [
    [390, 844],
    [539, 390],
    [740, 360],
  ]) {
    test(`phone settings return to the row that opened the page at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await page.goto("/");
      await page
        .getByRole("button", { name: "Open settings", exact: true })
        .tap();
      const dialog = page.getByRole("dialog", {
        name: "Settings",
        exact: true,
      });
      const row = dialog.getByRole("button", { name: "Data and privacy" });
      await expect(dialog).toHaveCSS("width", width + "px");
      await expect(dialog).toHaveCSS("height", height + "px");
      await expect(dialog.getByRole("switch")).toHaveCount(0);
      const scan = await new AxeBuilder({ page })
        .include("[data-app-modal]")
        .withTags(["wcag2a", "wcag2aa"])
        .analyze();
      expect(scan.violations.map((issue) => issue.id)).toEqual([]);
      await row.tap();
      await expect(
        dialog.getByRole("heading", { name: "Data and privacy", exact: true }),
      ).toBeFocused();
      await dialog
        .getByText("Layout generation", { exact: true })
        .scrollIntoViewIfNeeded();
      const back = dialog.getByRole("button", { name: "Back to settings" });
      await expect(back).toBeInViewport({ ratio: 1 });
      await back.tap();
      await expect(row).toBeInViewport({ ratio: 1 });
      await expect(row).toBeFocused();
      await dialog.getByRole("button", { name: "Close settings" }).tap();
      await expect(dialog).toBeHidden();
    });
  }
});
