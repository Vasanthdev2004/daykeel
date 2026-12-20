import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { AxeBuilder } from "@axe-core/playwright";

const password = "a day at the marina";
const note = "Private plan for next season";
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const saved = (p: Page) =>
  p.evaluate(() => localStorage.getItem("what-if.demo.v1"));
const invoice = (p: Page) => p.getByRole("slider", { name: "Invoice date" });
async function command(page: Page, name: string) {
  await page.keyboard.press("Control+k");
  const search = page.getByLabel("Search commands");
  await search.fill(name);
  await search.press("Enter");
}
async function privacy(page: Page) {
  if ((page.viewportSize()?.width ?? 0) >= 768)
    await button(page, "Settings").click();
  else if (await button(page, "Open settings").isVisible())
    await button(page, "Open settings").click();
  else {
    await page.getByRole("button", { name: /Decision actions for/ }).click();
    await page.getByRole("menuitem", { name: "Settings", exact: true }).click();
  }
  await button(page, "Data and privacy").click();
}
async function setup(page: Page) {
  await privacy(page);
  await button(page, "Set up vault").click();
  await page.getByLabel("New vault password").fill(password);
  await page.getByLabel("Confirm password").fill(password);
  await button(page, "Enable encryption").click();
  await expect(button(page, "Lock now")).toBeVisible();
}
async function unlock(page: Page, pass = password) {
  await page.getByLabel("Vault password", { exact: true }).fill(pass);
  await button(page, "Unlock vault").click();
}
async function track(page: Page) {
  await command(page, "Decision scorecard");
  await page.getByRole("button", { name: /^Track .*camera/i }).click();
  await page.getByLabel("Why this decision?").fill(note);
  await page.getByLabel("Expected result").fill("Keep the reserve intact");
  await page.getByLabel("Review date").fill("2025-03-11");
  await button(page, "Track decision").click();
  await expect(
    page.getByText("Due for review", { exact: false }).first(),
  ).toBeVisible();
  await page.keyboard.press("Escape");
}
test("vault migrates the whole device, holds the tab lock and rejects a bad password without replacing the ledger", async ({
  page,
  context,
}, info) => {
  await page.goto("/");
  await expect(invoice(page)).toBeVisible();
  await page.evaluate(() => {
    localStorage.setItem("daykeel.chat.v1.test-account", "[]");
    localStorage.setItem("daykeel.agent-reviews.v1", "[]");
    localStorage.setItem(
      "what-if.personal-report.v1.USD",
      '{"currency":"EUR","rate":"1.2345"}',
    );
  });
  await track(page);
  await expect.poll(() => saved(page)).toContain(note);
  await setup(page);
  const original = await saved(page);
  expect(original).toMatch(/^daykeel-vault:/);
  const records = await page.evaluate(() => JSON.stringify(localStorage));
  for (const value of [
    password,
    note,
    "test-account",
    "daykeel.agent-reviews",
    "personal-report",
    "Studio",
  ])
    expect(records).not.toContain(value);
  await button(page, "Lock now").click();
  await expect(invoice(page)).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Daykeel is locked" }),
  ).toBeVisible();
  await page.screenshot({ path: info.outputPath("locked.png") });
  expect(
    (await new AxeBuilder({ page }).include("main").analyze()).violations,
  ).toEqual([]);
  const second = await context.newPage();
  await second.goto("/");
  await expect(
    second.getByText("Daykeel is open in another tab"),
  ).toBeVisible();
  await second.close();
  await unlock(page, "incorrect");
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Couldn’t unlock",
  );
  expect(await saved(page)).toBe(original);
  await unlock(page);
  await invoice(page).press("ArrowRight");
  await expect.poll(() => saved(page)).not.toBe(original);
  await page.reload();
  await unlock(page);
  await expect(invoice(page)).toHaveAttribute("aria-valuenow", "6");
  await button(page, "Scorecard").click();
  await page.getByRole("button", { name: /^Review .*camera/i }).click();
  await page.getByRole("radio", { name: "Goal met" }).click();
  await page.getByLabel("What happened?").fill("Rent was covered.");
  await page
    .getByLabel("Why did it turn out this way?")
    .fill("The client paid on time.");
  await page.getByLabel(/Actual lowest balance/).fill("920.50");
  await button(page, "Save outcome").click();
  await expect(page.getByRole("dialog")).toContainText(
    "1 of 1 reviewed goals met.",
  );
  await page.screenshot({ path: info.outputPath("reviewed.png") });
  await page.keyboard.press("Escape");
  await command(page, "Lock vault");
  await unlock(page);
  await expect(invoice(page)).toBeVisible();
  await command(page, "Decision scorecard");
  await page.getByRole("button", { name: /^View .*camera/i }).click();
  await expect(page.getByRole("dialog")).toContainText("Rent was covered.");
  await expect(page.getByRole("dialog")).toContainText("$920.50");
  await button(page, "Reopen review").click();
  await expect(page.getByRole("dialog")).toContainText(
    "Success rate appears after the first review.",
  );
});
test("phone exports an encrypted backup, rotates the password and restores the old backup only after review", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/");
  await expect(button(page, "Open settings")).toBeVisible();
  await track(page);
  await setup(page);
  await page.screenshot({ path: info.outputPath("phone-vault.png") });
  await button(page, "Backup and restore").click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    button(page, "Export workspace backup").click(),
  ]);
  const backup = await readFile(await download.path(), "utf8");
  expect(download.suggestedFilename()).toBe("daykeel-encrypted-backup.json");
  expect(backup).not.toContain(note);
  expect(JSON.parse(backup).data).toMatch(/^daykeel-vault:/);
  await page.keyboard.press("Escape");
  await privacy(page);
  await button(page, "Change password").click();
  const next = "a new day on the water";
  await page.getByLabel("Current password").fill(password);
  await page.getByLabel("New vault password").fill(next);
  await page.getByLabel("Confirm password").fill(next);
  await page
    .getByRole("dialog", { name: "Change vault password" })
    .getByRole("button", { name: "Change password" })
    .click();
  await expect(page.getByText("Password changed")).toBeVisible();
  await button(page, "Lock now").click();
  await unlock(page);
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Couldn’t unlock",
  );
  await unlock(page, next);
  await expect(button(page, "Open settings")).toBeVisible();
  await command(page, "Backup and restore");
  await page.locator("#backup-file").setInputFiles(await download.path());
  await page.getByLabel("Backup password").fill(next);
  await button(page, "Unlock backup").click();
  await expect(page.getByText(/Couldn’t unlock this backup/)).toBeVisible();
  await page.getByLabel("Backup password").fill(password);
  await button(page, "Unlock backup").click();
  await expect(
    page.getByText("Replace all workspaces on this device?"),
  ).toBeVisible();
  await button(page, "Restore all workspaces").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await saved(page)).toMatch(/^daykeel-vault:/);
  await page.reload();
  await unlock(page, next);
  await expect(button(page, "Open settings")).toBeVisible();
  await command(page, "Decision scorecard");
  await expect(
    page.getByRole("button", { name: /^Review .*camera/i }),
  ).toBeVisible();
  await page.screenshot({ path: info.outputPath("phone-scorecard.png") });
});
test("an unsupported vault never starts a sample or overwrites its data", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem("what-if.demo.v1", "daykeel-vault:999:unknown"),
  );
  await page.goto("/");
  await unlock(page);
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Couldn’t unlock",
  );
  await expect(page.getByRole("button", { name: "Open settings" })).toHaveCount(
    0,
  );
  expect(await saved(page)).toBe("daykeel-vault:999:unknown");
});

test("a full disk still allows locking, authenticating and retrying a private edit", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const put = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (
        name === "what-if.demo.v1" &&
        document.documentElement.dataset.storageFull
      )
        throw new DOMException("Full", "QuotaExceededError");
      return put.call(this, name, value);
    };
  });
  await page.goto("/");
  await setup(page);
  await page.keyboard.press("Escape");
  const previous = await saved(page);
  await page.evaluate(
    () => (document.documentElement.dataset.storageFull = "1"),
  );
  await invoice(page).press("ArrowRight");
  await expect(button(page, "Retry save")).toBeVisible();
  await command(page, "Lock vault");
  await expect(page.getByText(/encrypted in this window only/)).toBeVisible();
  expect(await saved(page)).toEqual(previous);
  await unlock(page);
  await expect(invoice(page)).toHaveAttribute("aria-valuenow", "6");
  await page.evaluate(
    () => delete document.documentElement.dataset.storageFull,
  );
  await button(page, "Retry save").click();
  await expect(button(page, "Retry save")).toHaveCount(0);
  await expect.poll(() => saved(page)).not.toEqual(previous);
  await page.reload();
  await unlock(page);
  await expect(invoice(page)).toHaveAttribute("aria-valuenow", "6");
});

test("idle lock hides the workspace, interrupts sharing and resets the idle period on use", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.whatIfDesktop = {
      interfaces: async () => [],
      start: async () => ({ state: "off" }),
      status: async () => ({ state: "off" }),
      stop: async () => {
        document.documentElement.dataset.stopped = "yes";
      },
      approve: async () => {},
      onStatus: () => () => {},
      onWrite: () => () => {},
      resolveWrite: () => {},
      publish: () => {
        document.documentElement.dataset.snapshot = "published";
      },
      clearSnapshot: () => {
        document.documentElement.dataset.snapshot = "cleared";
      },
    };
  });
  const start = Date.parse("2027-03-05T07:15:00Z");
  await page.clock.setFixedTime(new Date(start));
  await page.goto("/");
  await setup(page);
  await expect(page.locator("html")).toHaveAttribute(
    "data-snapshot",
    "published",
  );
  await page.clock.setFixedTime(new Date(start + 14 * 60000));
  await page.keyboard.press("Escape");
  await page.clock.setFixedTime(new Date(start + 16 * 60000));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(invoice(page)).toBeVisible();
  await page.clock.setFixedTime(new Date(start + 30 * 60000));
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  await expect(button(page, "Unlock vault")).toBeVisible();
  await expect(invoice(page)).toHaveCount(0);
  await expect(page.locator("html")).toHaveAttribute(
    "data-snapshot",
    "cleared",
  );
  await expect(page.locator("html")).toHaveAttribute("data-stopped", "yes");
  await unlock(page);
  await expect(invoice(page)).toBeVisible();
});
