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
    "Shortcuts",
    "Data and privacy",
  ]) {
    await expect(nav.getByText(label, { exact: true })).toBeInViewport({
      ratio: 1,
    });
  }
  await button("General").press("End");
  await expect(button("Data and privacy")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(
    dialog.getByRole("heading", { name: "Data on this device" }),
  ).toBeVisible();

  await page.keyboard.press("/");
  await expect(search).toBeFocused();
  await search.fill("no matching setting");
  await expect(dialog.getByText("No matching settings")).toBeVisible();
  await button("Clear search").click();
  await expect(button("Find a setting")).toBeFocused();
  await expect(button("Data and privacy")).toHaveAttribute(
    "aria-current",
    "page",
  );

  await button("Find a setting").click();
  await search.fill("scheme");
  await search.press("Enter");
  await expect(
    dialog.getByRole("heading", { name: "Color scheme" }),
  ).toBeFocused();
  await expect(search).toHaveValue("scheme");
  await expect(search).toBeInViewport({ ratio: 1 });
  await expect(button("Close settings")).toBeInViewport({ ratio: 1 });
  await button("General").click();
  await expect(search).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});
