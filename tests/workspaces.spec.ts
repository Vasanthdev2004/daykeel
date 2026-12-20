import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { layout } from "../src/lib/layout-language";

// Start with the same Today screen and sample data as a fresh installation.
test.use({ storageState: { cookies: [], origins: [] } });

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const menu = (page: Page, name: string) => button(page, name + " Workspace");
const create = (page: Page) =>
  page.getByRole("dialog", { name: "Create workspace", exact: true });
// The number ticker also contains the hidden reels of digits.
const expectCash = (page: Page, amount: string) =>
  expect(
    page.locator("[data-today-cash]").getByText(amount, { exact: true }),
  ).toBeVisible();

async function switchTo(page: Page, from: string, to: string) {
  await menu(page, from).click();
  await page.getByRole("menuitemradio", { name: to, exact: true }).click();
  await expect(menu(page, to)).toBeVisible();
}

async function currency(page: Page, code: string) {
  await create(page)
    .getByRole("button", { name: "Currency", exact: true })
    .click();
  await page.getByLabel("Search currencies").fill(code);
  await page.getByRole("option", { name: code, exact: true }).click();
}

test("a new workspace starts empty and keeps its own balances, transactions and accounts across switches", async ({
  page,
}, info) => {
  await page.goto("/");
  await page
    .locator("[data-today]")
    .getByRole("button", { name: "New workspace", exact: true })
    .click();
  const form = create(page);
  await form.getByLabel("Workspace name").fill("  Side business  ");
  await currency(page, "INR");
  await form.getByLabel("Opening balance").fill("12500.50");
  await form.getByLabel("Reserve").fill("3000");
  await page.screenshot({
    path: info.outputPath("create.png"),
    animations: "disabled",
  });
  await button(page, "Create workspace").click();
  await expect(menu(page, "Side business")).toBeVisible();
  await expectCash(page, "₹12,500.50");
  await expect(page.locator("[data-today-status]")).toContainText("₹3,000");
  await expect(page.locator("[data-today-upcoming] li")).toHaveCount(0);
  await page.screenshot({
    path: info.outputPath("first-day.png"),
    animations: "disabled",
  });

  await page
    .locator("[data-today]")
    .getByRole("button", { name: "Add transaction" })
    .click();
  const entry = page.getByRole("dialog");
  await entry
    .getByLabel("Description", { exact: true })
    .fill("Packing supplies");
  await entry.getByLabel("Date", { exact: true }).fill("2024-03-01");
  await entry.getByLabel("Amount", { exact: true }).fill("75.50");
  await button(page, "Save transaction").click();
  await expectCash(page, "₹12,425");

  const accounts = page.getByRole("dialog", { name: "Accounts and transfers" });
  await button(page, "Accounts and transfers").click();
  await accounts.getByRole("button", { name: "Add account" }).click();
  await accounts.getByLabel("Account name").fill("Tax savings");
  await accounts.getByLabel("Opening balance").fill("900");
  await accounts.getByRole("button", { name: "Create account" }).click();
  await expect(
    accounts.getByRole("button", { name: /Tax savings/ }),
  ).toBeVisible();
  await page.keyboard.press("Escape");

  await menu(page, "Side business").click();
  await page
    .getByRole("menuitem", { name: "New workspace", exact: true })
    .click();
  await form.getByLabel("Workspace name").fill("Travel");
  await form.getByLabel("Reserve").fill("450");
  await button(page, "Create workspace").click();
  await expect(menu(page, "Travel")).toBeVisible();
  await expectCash(page, "₹0");
  await expect(page.locator('[data-today-status="short"]')).toContainText(
    "₹450 below",
  );
  await expect(
    page
      .locator("[data-today]")
      .getByRole("button", { name: "Add transaction" }),
  ).toBeVisible();
  await button(page, "Accounts and transfers").click();
  await expect(accounts).toContainText("Main account");
  await expect(accounts).not.toContainText("Tax savings");
  await page.keyboard.press("Escape");
  await switchTo(page, "Travel", "Personal");
  await expectCash(page, "$0");
  await switchTo(page, "Personal", "Studio");
  await expectCash(page, "$2,500");
  await switchTo(page, "Studio", "Side business");
  await page.reload();
  await expect(menu(page, "Side business")).toBeVisible();
  await expectCash(page, "₹900");
  await button(page, "Accounts and transfers").click();
  await accounts.getByRole("button", { name: /Main account/ }).click();
  await expectCash(page, "₹12,425");
  await button(page, "Transactions").click();
  await expect(
    page.getByRole("dialog", { name: "Transactions" }),
  ).toContainText("Packing supplies");
});

test("the keyboard flow rejects ambiguous names and invalid money, then renames without losing the ledger", async ({
  page,
}) => {
  await page.goto("/");
  await expect(menu(page, "Studio")).toBeVisible();
  await page.keyboard.press("Control+k");
  const search = page.getByLabel("Search commands");
  await search.fill("New workspace");
  await search.press("Enter");
  const form = create(page);
  const name = form.getByLabel("Workspace name");
  const open = form.getByLabel("Opening balance");
  const reserve = form.getByLabel("Reserve");
  for (const invalid of ["   ", " sTudIo "]) {
    await name.fill(invalid);
    await name.press("Enter");
    await expect(name).toHaveAttribute("aria-invalid", "true");
    await expect(form.getByRole("alert")).toBeVisible();
  }
  await name.fill("Holiday");
  await currency(page, "JPY");
  await open.fill("12.50");
  await open.press("Enter");
  await expect(open).toHaveAttribute("aria-invalid", "true");
  await open.fill("2000");
  await reserve.fill("-1");
  await reserve.press("Enter");
  await expect(reserve).toHaveAttribute("aria-invalid", "true");
  await reserve.fill("800");
  await reserve.press("Enter");
  await expectCash(page, "¥2,000");
  await menu(page, "Holiday").click();
  await page.getByRole("menuitem", { name: "Rename workspace" }).click();
  const rename = page
    .getByRole("dialog", { name: "Rename workspace" })
    .getByLabel("Workspace name");
  await expect(rename).toHaveValue("Holiday");
  await rename.fill("Japan trip");
  await rename.press("Enter");
  await expect(menu(page, "Japan trip")).toBeVisible();
  await page.reload();
  await expectCash(page, "¥2,000");
  await expect(page.locator("[data-today-status]")).toContainText("¥800");
  await menu(page, "Japan trip").click();
  await expect(
    page.getByRole("menuitemradio", { name: "Holiday" }),
  ).toHaveCount(0);
  await page
    .getByRole("menuitem", { name: "New workspace", exact: true })
    .click();
  await name.fill(" japan trip ");
  await name.press("Enter");
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await button(page, "Cancel").click();
  await expect(menu(page, "Japan trip")).toBeVisible();
});

test("a generated plan belongs to one workspace and its request omits private labels and amounts", async ({
  page,
}) => {
  const requests: string[] = [];
  await page.route("**/api/generate", (route) => {
    requests.push(route.request().postData()!);
    return route.fulfill({
      contentType: "text/event-stream",
      body:
        "data: " +
        JSON.stringify({
          choices: [{ delta: { content: layout("accounts") } }],
        }) +
        "\n\ndata: [DONE]\n\n",
    });
  });
  await page.goto("/");
  await menu(page, "Studio").click();
  await page.getByRole("menuitem", { name: "New workspace" }).click();
  await create(page).getByLabel("Workspace name").fill("Freelance clients");
  await create(page).getByLabel("Opening balance").fill("8231");
  await button(page, "Create workspace").click();
  await button(page, "Open the plan").click();
  await button(page, "Decision actions for Cash flow").press("F2");
  const title = page.getByLabel("Decision name", { exact: true });
  await title.fill("Client expenses");
  await title.press("Enter");
  await page.getByLabel("Ask a follow-up").fill("Reconcile my statements");
  await button(page, "Ask").click();
  const plan = page.locator('[data-plan-layout="ready"]');
  await expect(plan).toContainText("Accounts");
  expect(requests).toHaveLength(1);
  expect(requests[0]).not.toMatch(/Freelance clients|Client expenses|8231/);
  await switchTo(page, "Freelance clients", "Personal");
  await expect(button(page, "Decision actions for Cash flow")).toBeVisible();
  await expect(plan).toHaveCount(0);
  await switchTo(page, "Personal", "Freelance clients");
  await expect(
    button(page, "Decision actions for Client expenses"),
  ).toBeVisible();
  await expect(plan).toContainText("Accounts");
  expect(requests).toHaveLength(1);
});

test("restoring a backup recovers the selected workspace and inactive balances", async ({
  page,
}) => {
  async function backupPanel() {
    await page.keyboard.press("Control+k");
    const search = page.getByLabel("Search commands");
    await search.fill("Backup and restore");
    await search.press("Enter");
  }
  await page.goto("/");
  for (const [from, name, amount] of [
    ["Studio", "Freelance", "1200"],
    ["Freelance", "Trip", "95"],
  ]) {
    await menu(page, from).click();
    await page.getByRole("menuitem", { name: "New workspace" }).click();
    await create(page).getByLabel("Workspace name").fill(name);
    await create(page).getByLabel("Opening balance").fill(amount);
    await button(page, "Create workspace").click();
    await expect(menu(page, name)).toBeVisible();
  }
  await backupPanel();
  const download = page.waitForEvent("download");
  await button(page, "Export workspace backup").click();
  const file = await (await download).path();
  await page.keyboard.press("Escape");
  await switchTo(page, "Trip", "Freelance");
  await menu(page, "Freelance").click();
  await page.getByRole("menuitem", { name: "Rename workspace" }).click();
  await page.getByLabel("Workspace name").fill("Renamed");
  await button(page, "Rename workspace").click();
  await expect(menu(page, "Renamed")).toBeVisible();
  await backupPanel();
  await page.locator("#backup-file").setInputFiles(file);
  await expect(page.getByRole("dialog")).toContainText(
    "5 workspaces · 3 accounts",
  );
  await button(page, "Restore all workspaces").click();
  await expect(menu(page, "Trip")).toBeVisible();
  await expectCash(page, "$95");
  await page.reload();
  await switchTo(page, "Trip", "Freelance");
  await expectCash(page, "$1,200");
});

test.describe("touch workspace switcher", () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 640 } });

  test("a phone can create from Decisions and switch a long name from Today", async ({
    page,
  }, info) => {
    await page.goto("/");
    const title = "Family expenses and school supplies";
    await page.locator('[data-mobile-tab="decisions"]').tap();
    const decisions = page.getByRole("dialog", {
      name: "Decisions",
      exact: true,
    });
    await decisions.getByRole("button", { name: "Studio Workspace" }).tap();
    await page
      .getByRole("menuitem", { name: "New workspace", exact: true })
      .tap();
    const form = create(page);
    await expect(form).toBeVisible();
    await expect(decisions).toBeHidden();
    await form.getByLabel("Workspace name").fill(title);
    await form.getByLabel("Opening balance").fill("600");
    await page.screenshot({
      path: info.outputPath("phone-create.png"),
      animations: "disabled",
    });
    const scan = await new AxeBuilder({ page })
      .include('[role="dialog"]')
      .withTags(["wcag2a", "wcag2aa"])
      .analyze();
    expect(scan.violations.map((v) => v.id)).toEqual([]);
    await page.setViewportSize({ width: 320, height: 390 });
    expect(
      await form.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    ).toBe(true);
    await button(page, "Create workspace").tap();
    await expectCash(page, "$600");
    const header = page.locator("[data-work-header]");
    const trigger = header.getByRole("button", { name: title + " Workspace" });
    await expect(header.getByRole("heading", { name: "Today" })).toBeInViewport(
      { ratio: 1 },
    );
    const bounds = (await trigger.boundingBox())!;
    const actions = (await header
      .locator("[data-work-actions]")
      .boundingBox())!;
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(actions.x);
    await trigger.tap();
    await page.screenshot({
      path: info.outputPath("phone-switch.png"),
      animations: "disabled",
    });
    await page
      .getByRole("menuitemradio", { name: "Household", exact: true })
      .tap();
    await expectCash(page, "$2,100");
    await menu(page, "Household").tap();
    await page.getByRole("menuitemradio", { name: title, exact: true }).tap();
    await expectCash(page, "$600");
    expect(
      await page.evaluate(() => document.body.scrollWidth),
    ).toBeLessThanOrEqual(320);
    await page.locator('[data-mobile-tab="decisions"]').tap();
    await expect(
      decisions.getByRole("button", { name: "New decision" }),
    ).toBeInViewport({ ratio: 1 });
    await expect(
      decisions.getByRole("button", { name: "Search decisions" }),
    ).toBeInViewport({ ratio: 1 });
    await page.screenshot({
      path: info.outputPath("phone-decisions.png"),
      animations: "disabled",
    });
  });
});
