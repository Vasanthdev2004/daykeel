import { expect, test, type Locator } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route("**/api/generate", (route) => route.abort());
  await page.goto("/");
  await expect(page.locator("h1")).toContainText("camera");
});

async function centerX(locator: Locator) {
  const box = (await locator.boundingBox())!;
  return box.x + box.width / 2;
}

test("the keyboard can lock a purchase but rent stays fixed", async ({
  page,
}) => {
  const inspector = page.locator(".inspector");
  const purchase = inspector.getByRole("combobox", { name: "Purchase day" });
  const rentLock = inspector.getByRole("img", { name: "Rent is protected" });
  await expect(rentLock).toBeVisible();
  await expect(inspector.getByText("$1,600 · Fixed bill")).toBeVisible();
  await expect(inspector.getByRole("button", { name: /rent/i })).toHaveCount(0);
  await inspector
    .getByRole("button", { name: /Opening balance/ })
    .press("Enter");
  await expect(
    inspector.getByRole("heading", { name: "March 1 calculation" }),
  ).toBeVisible();
  await inspector.getByRole("button", { name: "Back" }).press("Enter");

  await purchase.focus();
  await page.keyboard.press("Tab");
  const lock = inspector.getByRole("button", {
    name: "Lock camera date",
    exact: true,
  });
  await expect(lock).toBeFocused();
  await lock.press("Space");
  await expect(purchase).toBeDisabled();
  await expect(inspector.getByLabel("Invoice day")).toBeEnabled();
  const unlock = inspector.getByRole("button", { name: "Unlock camera date" });
  await expect(unlock).toHaveAttribute("aria-pressed", "true");
  await unlock.press("Enter");
  await expect(purchase).toBeEnabled();
  await inspector.getByRole("button", { name: "Add bill" }).click();
  await page.getByRole("button", { name: "Confirm renewal" }).click();
  const remove = inspector.getByRole("button", { name: "Remove renewal" });
  await expect(remove).toBeVisible();
  expect(await centerX(remove)).toBeCloseTo(await centerX(rentLock), 0);
  await remove.click();
  await expect(rentLock).toBeVisible();
  await expect(inspector.getByText("Mar 12", { exact: true })).toBeVisible();
});

test.describe("narrow phone", () => {
  test.use({ viewport: { width: 320, height: 720 }, hasTouch: true });

  test("two-digit dates align and tapping the lock leaves both dates alone", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "Show inspector" }).tap();
    const inspector = page.locator(".inspector");
    const invoice = inspector.getByLabel("Invoice day");
    const purchase = inspector.getByLabel("Purchase day");
    await invoice.tap();
    await page.getByRole("option", { name: "Mar 19", exact: true }).tap();
    await expect(invoice).toHaveText("Mar 19");
    const lock = inspector.getByRole("button", {
      name: "Lock camera date",
      exact: true,
    });
    const rentLock = inspector.getByRole("img", { name: "Rent is protected" });
    expect(await centerX(invoice)).toBeCloseTo(await centerX(purchase), 0);
    expect(await centerX(lock)).toBeCloseTo(await centerX(rentLock), 0);
    for (const target of [
      lock,
      invoice,
      purchase,
      inspector.getByLabel("Minimum reserve"),
    ]) {
      expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await lock.tap();
    await expect(purchase).toBeDisabled();
    await expect(purchase).toHaveText("Mar 8");
    await expect(invoice).toHaveText("Mar 19");
    expect(
      await inspector.evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
  });
});
