import { expect, test, type Page } from "@playwright/test";

const invoice = (page: Page) =>
  page.getByRole("slider", { name: "Invoice date" });
const waiting = (page: Page) =>
  page.getByRole("heading", { name: "Daykeel is open in another tab" });
const saved = (page: Page) =>
  page.evaluate(() => localStorage.getItem("what-if.demo.v1"));

test("a second tab cannot erase a new bill and opens the latest ledger on retry", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await expect(invoice(page)).toBeVisible();
  const second = await context.newPage();
  await second.goto("/");
  await expect(waiting(second)).toBeVisible();
  await expect(invoice(second)).toHaveCount(0);

  await page.getByRole("button", { name: "Add bill", exact: true }).click();
  await page.getByRole("button", { name: "Confirm renewal" }).click();
  await expect(page.locator(".final")).toContainText("$2,780");
  const ledger = (await saved(page))!;
  expect(JSON.parse(ledger).Studio.ledger.renewal).toBe(true);

  const retry = second.getByRole("button", { name: "Try again" });
  await retry.click();
  await expect(waiting(second)).toBeVisible();
  expect(await saved(second)).toBe(ledger);
  await page.close();
  await retry.click();
  await expect(second.locator(".final")).toContainText("$2,780");
  await invoice(second).press("ArrowRight");
  await second.reload();
  await expect(invoice(second)).toHaveAttribute("aria-valuenow", "6");
  expect(JSON.parse((await saved(second))!).Studio.ledger).toEqual(
    JSON.parse(ledger).Studio.ledger,
  );
});

test("a restored page must acquire the editor again before it can write", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await expect(invoice(page)).toBeVisible();
  // Browser automation can disable the back/forward cache. Exercise both
  // lifecycle events directly so the cached-page path is always covered.
  await page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent("pagehide", { persisted: true }),
    ),
  );
  await expect(invoice(page)).toHaveCount(0);
  const other = await context.newPage();
  await other.goto("/");
  await invoice(other).press("ArrowRight");
  await expect(invoice(other)).toHaveAttribute("aria-valuenow", "6");
  const latest = await saved(other);
  await page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent("pageshow", { persisted: true }),
    ),
  );
  await expect(waiting(page)).toBeVisible();
  expect(await saved(page)).toBe(latest);
});

test("a browser without Web Locks never starts an unguarded writer", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "locks", { value: undefined });
  });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Editing is unavailable" }),
  ).toBeVisible();
  await expect(invoice(page)).toHaveCount(0);
  expect(await saved(page)).toBeNull();
});

test("an unreadable ledger still opens a temporary session without overwriting it", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("what-if.demo.v1", "{"));
  await page.goto("/");
  await invoice(page).press("ArrowRight");
  await expect(invoice(page)).toHaveAttribute("aria-valuenow", "6");
  expect(await saved(page)).toBe("{");
});
