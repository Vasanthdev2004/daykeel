import { expect, test, type Page } from "@playwright/test";
import { layout } from "../src/lib/layout-language";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
test.beforeEach(async ({ page }) => {
  await page.route("**/api/generate", (route) => route.abort());
  await page.goto("/");
  await expect(page.locator("h1")).toContainText("camera");
});

test("title actions support rename, focus and the workspace breadcrumb", async ({
  page,
}) => {
  const title = page.getByRole("button", { name: /Decision actions for/ });
  await title.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Rename decision" }).click();
  const input = page.getByLabel("Decision name", { exact: true });
  await expect(input).toBeFocused();
  await input.fill("Discarded edit");
  await input.press("Escape");
  await expect(title).toBeFocused();
  await expect(title).toContainText("Camera purchase");
  await title.dblclick();
  await input.fill("New camera");
  await input.press("Enter");
  await expect(title).toContainText("New camera");
  await button(page, "New decision in Studio").click();
  await expect(
    page.getByRole("dialog", { name: "New decision" }),
  ).toBeVisible();
});

test("keyboard command palette, composer menu and per-setting reset", async ({
  page,
}) => {
  await page.keyboard.press("Control+k");
  const input = page.getByLabel("Search commands");
  await expect(input).toBeFocused();
  await expect(page.locator("[data-slot=autocomplete-empty]")).toBeHidden();
  await page.screenshot({ path: "test-results/commands.png" });
  await input.fill("spending");
  await input.press("Enter");
  await expect(
    page.getByRole("button", { name: "Decision actions for Spending limit" }),
  ).toBeVisible();
  await button(page, "Composer actions").click();
  await page.getByRole("menuitem", { name: "All commands" }).click();
  await input.fill("no match abc");
  await expect(page.getByText("No matching commands")).toBeVisible();
  await input.fill("settings");
  await page.getByRole("option", { name: /^Settings/ }).click();
  const preference = page.getByRole("switch", { name: "Prompt suggestions" });
  await preference.click();
  await button(page, "Reset prompt suggestions").click();
  await expect(preference).toBeChecked();
  await expect(button(page, "Reset prompt suggestions")).toHaveCount(0);
});

test("edit and copy the prompt, stop in-flight generation and retry a failed layout", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.locator("h1").hover();
  await button(page, "Copy question").click();
  await expect(button(page, "Copied")).toBeAttached();
  const text = await page.locator("h1").innerText();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(text);
  await button(page, "Edit question").click();
  const input = page.getByLabel("Ask a follow-up");
  await expect(input).toHaveValue(text);
  await expect(input).toBeFocused();
  let attempts = 0;
  let release: () => void = () => {};
  const first = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/generate", async (route) => {
    attempts++;
    if (attempts === 1) await first;
    if (attempts === 2) return route.fulfill({ status: 422 });
    await route.fulfill({
      contentType: "text/event-stream",
      body:
        "data: " +
        JSON.stringify({
          choices: [{ delta: { content: layout("options") } }],
        }) +
        "\n\ndata: [DONE]\n\n",
    });
  });
  await input.fill("Client pays 2 weeks late");
  await input.press("Enter");
  await expect.poll(() => attempts).toBe(1);
  await expect(page.getByText(/Generating with/)).toBeVisible();
  await page.screenshot({ path: "test-results/generation-stop.png" });
  await button(page, "Stop generation").click();
  await expect(input).toHaveValue("Client pays 2 weeks late");
  release();
  await expect(button(page, "Ask")).toBeEnabled();
  await expect(page.locator(".verdict")).toContainText("On track");
  await input.press("Enter");
  await expect(page.getByText(/invalid layout/)).toBeVisible();
  await button(page, "Retry").click();
  await expect(page.locator(".verdict")).toContainText("−$300");
  expect(attempts).toBe(3);
});

test("Generated chart overlays and the daily table remain local at 390px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const calls: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/generate")) calls.push(r.url());
  });
  await page.getByLabel("Ask a follow-up").focus();
  await page.getByRole("button", { name: /^Switch decision · .+/ }).click();
  await page.getByRole("menuitemradio", { name: "Late payment" }).click();
  const chart = page.locator(".timeline");
  const original = chart.getByRole("button", { name: "Original $3,000" });
  await original.click();
  await expect(original).toHaveAttribute("aria-pressed", "false");
  await expect(chart.locator(".decision-line-chart-line")).toHaveCount(0);
  await chart.getByRole("button", { name: "$800 reserve" }).click();
  await expect(chart.locator("[data-series=reserve]")).toHaveCount(0);
  await expect(chart.locator(".breach-label")).toContainText("−$300");
  await chart.getByRole("radio", { name: "Chart" }).press("ArrowRight");
  await expect(
    chart.getByRole("radio", { name: "Daily balances" }),
  ).toBeChecked();
  await expect(
    chart.getByRole("row", { name: "Mar 12 −$300 $3,000 $800", exact: true }),
  ).toBeVisible();
  await chart
    .getByRole("button", { name: "Mar 12", exact: true })
    .scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/daily-balances.png" });
  await chart.getByRole("button", { name: "Mar 12", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "March 12 calculation" }),
  ).toBeVisible();
  expect(calls).toHaveLength(0);
});

test("mobile command selection and Escape during generation leave the typed question intact", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.keyboard.press("Control+k");
  await page.getByLabel("Search commands").fill("add sample");
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("dialog", { name: "Add sample bill" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  const input = page.getByLabel("Ask a follow-up");
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/generate", async (route) => {
    await gate;
    await route.abort();
  });
  await input.fill("Hold this question");
  await input.press("Enter");
  await expect(button(page, "Stop generation")).toBeVisible();
  await page.keyboard.press("Escape");
  release();
  await expect(button(page, "Ask")).toBeEnabled();
  await expect(input).toHaveValue("Hold this question");
});
test("the panel maximizes and restores without changing review or the saved width", async ({
  page,
}) => {
  const panel = page.locator("aside:has(.inspector)");
  await button(page, "Compare").click();
  const width = await panel.evaluate((el) => el.clientWidth);
  await button(page, "Maximize panel").click();
  await expect(button(page, "Restore panel size")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.locator(".compare")).toBeVisible();
  await expect
    .poll(() => panel.evaluate((el) => el.clientWidth))
    .toBeGreaterThan(width);
  await page.keyboard.press("Escape");
  await expect(button(page, "Maximize panel")).toBeVisible();
  await expect(page.locator(".compare")).toBeVisible();
  expect(await panel.evaluate((el) => el.clientWidth)).toBe(width);
});
