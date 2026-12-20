import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { layout } from "../src/lib/layout-language";

function button(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true });
}
async function openLate(page: Page) {
  await page.goto("/");
  if (page.viewportSize()!.width < 768)
    await page.getByLabel("Ask a follow-up").focus();
  await page
    .getByRole("button", { name: /^Switch decision · / })
    .press("Enter");
  await page
    .getByRole("menuitemradio", { name: "Late payment" })
    .press("Enter");
  await expect(page.locator(".verdict")).toContainText(
    "March 12 · $300 short of rent",
  );
  await expect(page.locator(".verdict")).toContainText("$1,100");
  await page.getByText("Keep March 8 and split the invoice").click();
}

async function entry(page: Page, label: string, value: string) {
  const input = page.getByRole("textbox", { name: label, exact: true });
  await input.fill(value);
  await input.press("Enter");
}
const snapshot = (page: Page) =>
  page.evaluate(() => {
    const w = JSON.parse(localStorage.getItem("what-if.demo.v1")!).Studio;
    return {
      ledger: w.ledger,
      plan: w.tools.find((d: { id: string }) => d.id === w.active).plan,
    };
  });

test("an advance, a one-yen proof and a revised saved offer stay local", async ({
  page,
}) => {
  const errors: string[] = [],
    calls: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/api/generate", (route) => {
    calls.push(route.request().method());
    return route.abort();
  });
  await openLate(page);
  await button(page, "Try €1,000 split").click();
  await entry(page, "Client cap", "900");
  await expect(page.locator(".verdict")).toContainText("$110 below reserve");
  await expect(page.locator(".draft")).toHaveCount(0);
  await expect(page.locator(".tool")).toContainText("€100 short");
  const before = await snapshot(page);
  await button(page, "Find a cheaper camera").click();
  const card = page.locator("[data-slot=counteroffer]");
  await expect(card).toContainText("¥163,500");
  await expect(page.getByLabel("Purchase day")).toBeDisabled();
  await expect(page.locator(".verdict")).toContainText("$690");
  await expect(page.locator(".final")).toContainText("$3,000");
  await entry(page, "Client offer", "873");
  await expect(card).toContainText("¥159,045");
  await button(page, "Undo").click();
  await expect(button(page, "Use ¥163,500")).toBeEnabled();
  const slider = page.getByRole("slider", { name: "Advance amount" });
  await slider.press("ArrowLeft");
  await expect(page.getByLabel("Client offer")).toHaveValue("899.99");
  await slider.press("ArrowRight");
  await button(page, "Use ¥163,500").press("Enter");
  await expect(page.locator(".final")).toContainText("$3,110");
  await expect(page.locator(".draft")).toContainText(
    "€900 by March 11 and €2,100 on March 19",
  );
  await expect(page.locator(".draft")).not.toContainText(
    /¥|\$|rent|reserve|camera|balance/i,
  );
  await button(page, "Try ¥1 more").press("Enter");
  await expect(page.locator(".verdict")).toContainText("$799.99");
  await expect(page.locator(".draft")).toHaveCount(0);
  await button(page, "Undo ¥1").click();
  await button(page, "Check a price").click();
  await entry(page, "Price to test", "162000");
  await expect(page.locator(".verdict")).toContainText("$810");
  await expect(page.locator(".draft")).toContainText("€900 by March 11");
  await button(page, "Payment terms").click();
  await expect(page.locator(".tool").first()).toContainText("€890.91");
  await button(page, "Adjust purchase budget").click();
  await expect(card).toContainText("¥180,000");
  await button(page, "Use ¥163,500").click();
  await button(page, "Pin decision").click();
  await page.reload();
  await expect(button(page, "Unpin decision")).toBeVisible();
  await expect(page.getByLabel("Client offer")).toHaveValue("900");
  const applied = await snapshot(page);
  expect(applied.ledger).toEqual(before.ledger);
  expect(applied.plan).toMatchObject({
    price: "163500n",
    purchase: 8,
    locked: true,
    cap: "90000n",
    early: "90000n",
  });
  await button(page, "Add bill").click();
  await button(page, "Confirm renewal").click();
  const notice = page.locator(".notice");
  await expect(notice).toContainText("¥163,500 limit");
  await expect(notice).toContainText("¥130,500 limit");
  await expect(notice).toContainText("$580");
  await expect(page.locator(".draft")).toHaveCount(0);
  await page.reload();
  await expect(notice).toContainText("€200 software renewal");
  expect((await snapshot(page)).plan).toEqual(applied.plan);
  await button(page, "Review and use ¥130,500").click();
  await expect(page.locator(".verdict")).toContainText("$800");
  await expect(page.locator(".draft")).toContainText(
    "€900 by March 11 and €2,100 on March 19",
  );
  await entry(page, "Client offer", "0");
  await expect(card).toContainText("Even without the purchase");
  await expect(page.locator(".draft")).toHaveCount(0);
  await entry(page, "Client offer", "900");
  await entry(page, "USD per EUR", "");
  await expect(card).toContainText("Enter a rate");
  await expect(page.locator(".draft")).toHaveCount(0);
  await button(page, "Undo").click();
  await page.getByRole("slider", { name: "Invoice date" }).press("Home");
  await expect(card).toBeHidden();
  await expect(page.getByText(/invoice already arrives/)).toBeVisible();
  expect((await snapshot(page)).plan.early).toBe("0n");
  expect(errors).toEqual([]);
  expect(calls).toEqual([]);
});

for (const [width, theme] of [
  [390, "dark"],
  [390, "light"],
  [539, "dark"],
  [1440, "light"],
  [1440, "dark"],
] as const) {
  test("counteroffer screen " + width + " " + theme, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
    await page.addInitScript(
      (theme) =>
        localStorage.setItem(
          "what-if.preferences.v1",
          JSON.stringify({ theme }),
        ),
      theme,
    );
    await page.route("**/api/generate", (route) => route.abort());
    await openLate(page);
    await entry(page, "Client cap", "900");
    await button(page, "Find a cheaper camera").press("Enter");
    const card = page.locator("[data-slot=counteroffer]");
    await expect(card).toContainText("¥163,500");
    await expect(
      page.getByRole("textbox", { name: "Client offer" }),
    ).toHaveValue("900");
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: "test-results/counter-" + width + "-" + theme + ".png",
      animations: "disabled",
    });
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(
      violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .flatMap((v) => v.nodes.map((n) => [v.id, n.html, n.failureSummary])),
    ).toEqual([]);
    expect(
      await card.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    ).toBe(true);
    await button(page, "Use ¥163,500").click();
    await expect(page.locator(".draft")).toContainText("€2,100");
  });
}

test("counteroffer stream reuses the last layout and preserves the original quote", async ({
  page,
}) => {
  const prompts = [
    "Client pays the invoice late on March 19. Keep the camera date. Show an invoice split.",
    "They can only do €900. I can change cameras. What’s my budget?",
  ];
  const patch =
    'root = Decision([verdict, counter, chart])\ncounter = Counteroffer("purchase")\nsplit = null';
  let index = 0;
  await page.route("**/api/generate", async (route) => {
    const body = route.request().postDataJSON();
    expect(body.question).toBe(prompts[index]);
    expect(body.previous).toBe(index === 0 ? undefined : layout("split"));
    expect(JSON.stringify(body)).not.toMatch(/180000|90000|reserve|offerBase/);
    const content = index++ === 0 ? layout("split") : patch;
    await route.fulfill({
      contentType: "text/event-stream",
      body:
        "data: " +
        JSON.stringify({ choices: [{ delta: { content } }] }) +
        "\n\ndata: [DONE]\n\n",
    });
  });
  await page.goto("/");
  for (const q of prompts) {
    await page.getByLabel("Ask a follow-up").fill(q);
    await button(page, "Ask").click();
    await expect(page.locator("h1")).toHaveText(q);
  }
  await expect(page.getByLabel("Purchase day")).toBeDisabled();
  await expect(page.getByLabel("Client offer")).toHaveValue("900");
  await button(page, "Use ¥163,500").click();
  await expect(page.locator(".draft")).toContainText("€900 by March 11");
  expect((await snapshot(page)).plan.offerBase.price).toBe("180000n");
  expect(index).toBe(2);
});
