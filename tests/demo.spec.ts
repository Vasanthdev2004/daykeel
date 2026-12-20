import { test, expect, type Page } from "@playwright/test";
import { layout } from "../src/lib/layout-language";

const click = (page: Page, name: string) =>
  page
    .getByRole("button", {
      name: name === "Switch decision" ? /^Switch decision · .+/ : name,
      exact: true,
    })
    .click();
const chooseMenu = async (page: Page, label: string, name: string) => {
  await click(page, label);
  await page.getByRole("menuitemradio", { name, exact: true }).click();
};
const chooseOption = async (page: Page, label: string, name: string) => {
  await page.getByRole("combobox", { name: label, exact: true }).click();
  await page.getByRole("option", { name, exact: true }).click();
};
const capture = async (page: Page, name: string) => {
  await page.mouse.move(2, 2);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: "test-results/" + name + ".png" });
};
test.beforeEach(async ({ page }) => {
  // Keep the normal UI tests independent of account usage. The opt-in Codex
  // test exercises the same composer against the real local CLI.
  await page.route("**/api/generate", async (route) => {
    const { selection, question } = route.request().postDataJSON();
    expect(selection).toEqual({ provider: "codex", model: "gpt-6.3-astra" });
    const programs: Record<string, string> = {
      "Rent can’t move. Options?": layout("options"),
      "Keep the camera date": layout("split"),
      "How much can I spend?": layout("price"),
      "Client pays 2 weeks late": layout("options"),
    };
    const content = programs[question];
    expect(content).toBeTruthy();
    await route.fulfill({
      contentType: "text/event-stream",
      body:
        "data: " +
        JSON.stringify({ choices: [{ delta: { content } }] }) +
        "\n\ndata: [DONE]\n\n",
    });
  });
  await page.goto("/");
  await expect(page.locator("h1")).toContainText("camera");
});

test("the full March decision, renewal, persistence and isolation", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const calls: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("api/generate")) calls.push(r.url());
  });
  await expect(page.getByText("Live layouts")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Choose provider and model" }),
  ).toContainText("GPT-6.3-Astra");
  await capture(page, "01-original");
  const slider = page.getByRole("slider", { name: "Invoice date" });
  const rect = (await slider.boundingBox())!,
    track = (await page.locator(".track").boundingBox())!;
  await page.mouse.move(rect.x + 40, rect.y + 12);
  await page.mouse.down();
  await page.mouse.move(rect.x + 40 + (14 * track.width) / 30, rect.y + 12, {
    steps: 25,
  });
  await page.mouse.up();
  await expect(slider).toHaveAttribute("aria-valuenow", "19");
  await expect(page.locator(".verdict")).toContainText("−$300");
  await expect(page.locator(".final")).toContainText("$3,000");
  expect(calls).toHaveLength(0);
  await click(page, "Compare");
  await expect(page.locator(".compare")).toContainText("−$300");
  await capture(page, "02-late");
  await click(page, "Assumptions");
  await click(page, "Rent can’t move. Options?");
  await expect(page.getByText("Move the purchase to March 22")).toBeVisible();
  await click(page, "Keep the camera date");
  await expect(page.getByLabel("Purchase day")).toBeDisabled();
  await click(page, "Try €1,000 split");
  await expect(page.locator(".draft")).toContainText("€2,000 on March 19");
  await capture(page, "03-split");
  await click(page, "Try one cent less");
  await expect(page.locator(".verdict")).toContainText("$799.99");
  await capture(page, "04-proof");
  await click(page, "Try €1,000 split");
  await click(page, "Pin decision");
  await chooseMenu(page, "Studio Workspace", "Household");
  await expect(page.locator("h1")).toContainText("laptop");
  await chooseMenu(page, "Household Workspace", "Studio");
  await page.reload();
  await expect(page.getByLabel("Unpin decision")).toBeVisible();
  await click(page, "Add bill");
  await click(page, "Confirm renewal");
  await expect(page.locator(".notice")).toContainText("$220 below");
  await expect(page.locator(".draft")).toHaveCount(0);
  await capture(page, "05-renewal");
  await click(page, "Review €1,200 proposal");
  await expect(page.locator(".draft")).toContainText(
    "€1,200 by March 11 and €1,800 on March 19",
  );
  await expect(page.locator(".final")).toContainText("$2,780");
  await capture(page, "06-revised");
  await chooseMenu(page, "Studio Workspace", "Household");
  await expect(page.getByLabel("Remove renewal")).toHaveCount(0);
  expect(errors).toEqual([]);
  expect(calls).toHaveLength(2);
});

test("keyboard timing, price, reserve and blocked rate", async ({ page }) => {
  const slider = page.getByRole("slider", { name: "Invoice date" });
  await slider.focus();
  for (let i = 0; i < 14; i++) await page.keyboard.press("ArrowRight");
  await expect(slider).toHaveAttribute("aria-valuenow", "19");
  await click(page, "How much can I spend?");
  await expect(page.locator(".tool")).toContainText("¥15,000");
  await click(page, "Use limit");
  await expect(page.locator(".verdict")).toContainText("$800");
  await click(page, "Try ¥1 more");
  await expect(page.locator(".verdict")).toContainText("$799.99");
  await page.getByLabel("USD per EUR").fill("");
  await page.getByLabel("USD per EUR").press("Enter");
  await expect(page.locator(".verdict")).toContainText("Add a EUR rate");
  await expect(page.locator(".timeline")).toHaveCount(0);
  await click(page, "Undo");
  await expect(page.locator(".timeline")).toBeVisible();
  await page.getByLabel("Minimum reserve").fill("3500");
  await page.getByLabel("Minimum reserve").press("Enter");
  await expect(page.locator(".verdict")).toContainText("March 1,");
});

test("phone editing, comparison and scenario copy", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await capture(page, "mobile");
  await page.getByRole("button", { name: /Decision actions for/ }).click();
  await page.getByRole("menuitem", { name: "Duplicate scenario" }).click();
  await click(page, "Create copy");
  await click(page, "Show inspector");
  await chooseOption(page, "Invoice day", "Mar 19");
  await click(page, "Review");
  await expect(page.locator(".compare")).toContainText("−$300");
  await click(page, "Close inspector");
  await expect(page.locator(".verdict")).toContainText("−$300");
  expect(
    await page
      .locator("main")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  await page.getByRole("button", { name: /Decision actions for/ }).click();
  await page.getByRole("menuitem", { name: "Discard scenario" }).click();
  await click(page, "Discard copy");
  await expect(page.locator(".verdict")).toContainText("On track");
});
test("Sidebar rails resize, persist, collapse and restore, and sidebar search opens a decision", async ({
  page,
}) => {
  const sidebar = page.locator("[data-slot=sidebar-container]");
  const drag = async (selector: string, x: number) => {
    const rail = page.locator(selector);
    await expect(rail).toBeVisible();
    const rect = (await rail.boundingBox())!;
    const y = rect.y + rect.height / 2;
    await page.mouse.move(rect.x + rect.width / 2, y);
    await page.mouse.down();
    await page.mouse.move(x, y, { steps: 15 });
    await page.mouse.up();
  };
  await drag("[data-slot=sidebar-rail]", 311);
  await expect
    .poll(async () => (await sidebar.boundingBox())?.width)
    .toBeGreaterThan(300);
  await page.reload();
  await expect(sidebar).toBeVisible();
  await expect
    .poll(async () => (await sidebar.boundingBox())?.width)
    .toBeGreaterThan(300);
  await drag("[data-slot=sidebar-rail]", 16);
  await expect(sidebar).not.toBeInViewport();
  await drag("[data-slot=sidebar-restore-handle]", 296);
  await expect(sidebar).toBeInViewport();
  await page.keyboard.press("Control+b");
  await expect(sidebar).not.toBeInViewport();
  await page.keyboard.press("Control+b");
  await expect(sidebar).toBeInViewport();
  await drag("[aria-label='Resize inspector']", 1070);
  await expect
    .poll(async () =>
      Number(
        await page.getByLabel("Resize inspector").getAttribute("aria-valuenow"),
      ),
    )
    .toBeGreaterThan(345);
  await click(page, "Search decisions");
  const search = page.getByRole("combobox", { name: "Search decisions" });
  await search.fill("limit");
  await search.press("Enter");
  await expect(page.locator(".tool")).toContainText("¥15,000");
});

test("mobile sidebar swaps workspaces and closes on selection", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("[data-mobile-tab='decisions']").click();
  const sheet = page.getByRole("dialog", { name: "Decisions" });
  await expect(sheet).toBeVisible();
  await chooseMenu(page, "Studio Workspace", "Household");
  await expect(sheet).toBeHidden();
  await expect(page.locator("h1")).toContainText("laptop");
});

test("dragging the payment date takes a single undo step", async ({ page }) => {
  const slider = page.getByRole("slider", { name: "Invoice date" });
  const rect = (await slider.boundingBox())!,
    track = (await page.locator(".track").boundingBox())!;
  await page.mouse.move(rect.x + 40, rect.y + 12);
  await page.mouse.down();
  await page.mouse.move(rect.x + 40 + (14 * track.width) / 30, rect.y + 12, {
    steps: 25,
  });
  await page.mouse.up();
  await expect(slider).toHaveAttribute("aria-valuenow", "19");
  await click(page, "Undo");
  await expect(slider).toHaveAttribute("aria-valuenow", "5");
});

test("decision menu at the annotated width and compact controls on a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 539, height: 736 });
  const editor = page.getByLabel("Ask a follow-up");
  await editor.focus();
  const trigger = page.getByRole("button", { name: "Switch decision" });
  await expect(trigger).toContainText("Camera purchase");
  await trigger.focus();
  await page.keyboard.press("ArrowDown");
  await expect(
    page.getByRole("menuitemradio", { name: "Camera purchase" }),
  ).toHaveAttribute("aria-checked", "true");
  await capture(page, "decision-menu");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await chooseMenu(page, "Switch decision", "Late payment");
  await expect(page.locator(".verdict")).toContainText("−$300");
  await page.setViewportSize({ width: 390, height: 844 });
  await editor.focus();
  await chooseMenu(page, "Switch decision", "Spending limit");
  await expect(page.locator(".tool")).toContainText("¥15,000");
  await editor.focus();
  await click(page, "Switch decision");
  await page.getByRole("menuitem", { name: "New decision" }).click();
  await expect(
    page.getByRole("dialog", { name: "New decision" }),
  ).toBeVisible();
});

test("plan card menu opens the calculation and preserves the current decision", async ({
  page,
}) => {
  await click(page, "Plan actions");
  await page.getByRole("menuitem", { name: "March 12 calculation" }).click();
  await expect(
    page.getByRole("heading", { name: "March 12 calculation" }),
  ).toBeVisible();
  await click(page, "Back");
  await click(page, "Plan actions");
  await page.getByRole("menuitem", { name: "Pin decision" }).click();
  await expect(
    page.getByLabel("Unpin decision", { exact: true }),
  ).toBeVisible();
  await click(page, "Reset sample data");
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await click(page, "Cancel");
  await expect(
    page.getByLabel("Unpin decision", { exact: true }),
  ).toBeVisible();
});

test("settings apply across reloads without touching the ledger", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await click(page, "Settings");
  const dialog = page.getByRole("dialog", { name: "Settings", exact: true });
  await expect(dialog).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await capture(page, "settings");
  await page.getByRole("switch", { name: "Prompt suggestions" }).click();
  await page.getByRole("switch", { name: "Send with Enter" }).click();
  await chooseOption(page, "Reporting currency", "JPY");
  await click(page, "Appearance");
  await chooseOption(page, "Color scheme", "Light");
  await dialog.getByRole("combobox", { name: "Decision width" }).click();
  await expect(page.getByRole("listbox")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox")).toBeHidden();
  await expect(dialog).toBeVisible();
  await chooseOption(page, "Decision width", "Wide");
  await expect(page.locator("html")).toHaveAttribute("data-chat-width", "wide");
  await expect(page.getByRole("listbox")).toBeHidden();
  await expect(
    dialog.getByRole("combobox", { name: "Decision width" }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(page.locator("h1")).toContainText("camera");
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  await expect(page.getByText("Compare options", { exact: true })).toBeHidden();
  await expect(page.locator(".verdict")).toContainText("$3,000");
  await expect(page.locator(".notice")).toHaveCount(0);
  await click(page, "Compare");
  await expect(page.locator(".compare")).toContainText("¥450,000");
  await capture(page, "light-review");
  await page.keyboard.press("Control+,");
  await expect(dialog).toBeVisible();
  await page.getByLabel("Search settings").fill("width");
  await expect(
    dialog.getByRole("combobox", { name: "Decision width" }),
  ).toHaveText("Wide");
  await click(page, "Restore default settings");
  await click(page, "Close settings");
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(page.locator(".compare")).toContainText("$3,000");
  await expect(
    page.getByText("Compare options", { exact: true }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("compact settings search and sheet dropdowns stay above their parent", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await click(page, "Open settings");
  await click(page, "Find a setting");
  await page.getByLabel("Search settings").fill("scheme");
  await page.keyboard.press("Enter");
  await page.getByText("Light", { exact: true }).click();
  await expect(page.getByRole("radio", { name: "Light" })).toBeChecked();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  await click(page, "Back to settings");
  await expect(page.getByLabel("Search settings")).toHaveValue("scheme");
  await click(page, "Close settings search");
  await click(page, "General");
  await capture(page, "settings-mobile");
  await click(page, "Close settings");
  await page.getByRole("button", { name: /Decision actions for/ }).click();
  await page.getByRole("menuitem", { name: "Compare with original" }).click();
  await chooseOption(page, "Reporting currency", "JPY");
  await expect(page.locator(".compare")).toContainText("¥450,000");
  await click(page, "Close inspector");
  await page.locator("[data-mobile-tab='decisions']").click();
  await click(page, "Settings");
  await click(page, "Keyboard");
  await expect(page.getByRole("radio", { name: "Send message" })).toBeChecked();
  await page.getByText("Insert new line", { exact: true }).click();
  await expect(
    page.getByRole("radio", { name: "Insert new line" }),
  ).toBeChecked();
  await click(page, "Close settings");
  const prompt = page.getByLabel("Ask a follow-up");
  await prompt.fill("Client pays 2 weeks late");
  await prompt.press("Enter");
  await expect(prompt).toHaveValue("Client pays 2 weeks late\n");
  await prompt.press("Control+Enter");
  await expect(page.locator(".verdict")).toContainText("−$300");
});
test("Generated chart tracks dated postings and option controls keep the current plan visible", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1370, height: 1110 });
  await chooseMenu(page, "Switch decision", "Spending limit");
  await click(page, "Use limit");
  await click(page, "Rent can’t move. Options?");
  const chart = page.locator(".timeline");
  await expect(chart.locator(".final")).toContainText("$4,100");
  await expect(
    page.getByRole("button", { name: /Keep March 8/ }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(chart.locator(".decision-area-chart-area-line")).toHaveAttribute(
    "d",
    /L576,/,
  );
  await expect(chart.locator(".decision-line-chart-line")).toHaveCount(1);
  await expect(
    chart.getByRole("row", {
      name: "March 19 $4,100 $3,000 $800",
      exact: true,
    }),
  ).toHaveCount(1);
  await capture(page, "timeline-compare");
  const plot = chart.locator(".track");
  const rect = (await plot.boundingBox())!;
  await plot.hover({
    position: { x: rect.width * 0.6, y: rect.height * 0.44 },
  });
  const tooltip = chart.getByRole("tooltip");
  await expect(tooltip).toContainText("March 19");
  await expect(tooltip).toContainText("Projected$4,100");
  await expect(tooltip).toContainText("Original$3,000");
  await page.screenshot({ path: "test-results/timeline-tooltip.png" });
  await page.mouse.move(2, 2);
  await click(page, "Settings");
  await click(page, "Appearance");
  await chooseOption(page, "Color scheme", "Light");
  await page.keyboard.press("Escape");
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  await capture(page, "timeline-light");
  await page.setViewportSize({ width: 390, height: 1024 });
  await expect(chart).toBeVisible();
  expect(await chart.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await capture(page, "timeline-mobile");
  await page.keyboard.press("1");
  await expect(
    page.getByRole("button", { name: /Camera purchase, March 22/ }),
  ).toBeVisible();
});

test("rent before a same-day receipt still has a breach and a positive daily close", async ({
  page,
}) => {
  await chooseOption(page, "Invoice day", "Mar 12");
  await expect(page.locator(".breach-label")).toContainText("Mar 12 · −$300");
  await expect(
    page
      .locator(".timeline")
      .getByRole("row", { name: "March 12 $3,000 $3,000 $800", exact: true }),
  ).toHaveCount(1);
  await page.getByRole("slider", { name: "Invoice date" }).press("End");
  await expect(
    page.getByRole("slider", { name: "Invoice date" }),
  ).toHaveAttribute("aria-valuenow", "31");
  await page.getByRole("slider", { name: "Invoice date" }).press("Home");
  await expect(
    page.getByRole("slider", { name: "Invoice date" }),
  ).toHaveAttribute("aria-valuenow", "1");
});
