import { expect, test } from "@playwright/test";

test("compact CSV review keeps actions visible and totals only selected rows", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  await page.locator("[data-mobile-tab='decisions']").click();
  await page.getByRole("button", { name: "Import CSV", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Import CSV" });
  await dialog.getByRole("button", { name: "Try sample CSV" }).click();
  const mapping = dialog.getByRole("button", {
    name: "Review columns and formats",
  });
  await expect(mapping).toHaveAttribute("aria-expanded", "false");
  await expect(dialog.getByText("+$2,780 · USD")).toBeVisible();
  const action = dialog.getByRole("button", { name: "Import 5 transactions" });
  await expect(action).toBeInViewport({ ratio: 1 });
  await mapping.click();
  await expect(
    dialog.getByRole("combobox", { name: "Date column" }),
  ).toBeVisible();
  await expect(action).toBeInViewport({ ratio: 1 });
  await mapping.click();
  await dialog.getByRole("checkbox", { name: "Include line 2" }).click();
  await expect(dialog.getByText("+$280 · USD")).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Import 4 transactions" }),
  ).toBeEnabled();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
});
