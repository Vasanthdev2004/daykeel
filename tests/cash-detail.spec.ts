import { expect, test, type Page } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";

async function drag(page: Page, day = 19) {
  const slider = page.getByRole("slider", { name: "Invoice date" });
  await slider.scrollIntoViewIfNeeded();
  const rect = (await slider.boundingBox())!,
    track = (await page.locator(".track").boundingBox())!;
  const x = rect.x + rect.width / 2,
    y = rect.y + rect.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + ((day - 5) * track.width) / 30, y, { steps: 10 });
  await page.mouse.up();
  await expect(slider).toHaveAttribute("aria-valuenow", String(day));
}

for (const width of [390, 1440, 360]) {
  test(
    "review a late invoice and draft a payment request at " + width,
    async ({ page }, info) => {
      const unexpected: string[] = [];
      page.on("pageerror", (e) => unexpected.push(e.message));
      await page.route("**/api/generate", (route) => {
        unexpected.push("model call");
        return route.abort();
      });
      await page.setViewportSize({
        width,
        height: width === 360 ? 740 : width === 390 ? 844 : 900,
      });
      if (width === 360) await page.emulateMedia({ reducedMotion: "reduce" });
      await page.addInitScript(
        (theme) =>
          localStorage.setItem(
            "what-if.preferences.v1",
            JSON.stringify({ theme }),
          ),
        width === 360 ? "light" : "dark",
      );
      await page.goto("/");
      await drag(page);
      const label = page.locator(".breach-label");
      await expect(label).toHaveText("Mar 12 · −$300");
      await label.click();
      const dialog = page.getByRole("dialog", { name: "Cash details" });
      await expect(page.locator(".track [role=tooltip]")).toHaveCount(0);
      const button = (name: string) =>
        dialog.getByRole("button", { name, exact: true });
      await expect(dialog).toContainText("$1,100 below reserve");
      await expect(dialog).toContainText("March 19");
      await expect(button("Use €1,000 minimum")).toBeInViewport();
      const capture = async (name: string) => {
        await page.screenshot({
          path: info.outputPath(name + ".png"),
          animations: "disabled",
        });
      };
      await capture("shortfall");
      const slider = dialog.getByRole("slider", { name: "Invoice advance" });
      await slider.press("ArrowRight");
      await expect(slider).toHaveAttribute("aria-valuetext", "€50");
      await expect(dialog).toContainText("$1,045 below reserve");
      await button("Use €1,000 minimum").click();
      await expect(dialog).toContainText("Reserve held");
      await expect(dialog).toContainText("$800");
      await expect(page.locator(".verdict")).toContainText("$800");
      await expect(page.locator(".timeline dl")).toContainText("Advance");
      await capture("held");
      if (width < 640) {
        const track = (await page.locator(".track").boundingBox())!;
        const sheet = (await dialog.boundingBox())!;
        expect(track.y + track.height).toBeLessThan(sheet.y);
      }
      await button("Draft client message").click();
      await expect(dialog.locator(".draft")).toContainText(
        "€1,000 by March 11",
      );
      await expect(dialog.locator(".draft")).toContainText(
        "€2,000 on March 19",
      );
      await expect(dialog.locator(".draft")).not.toContainText(
        /reserve|balance|rent|\$/i,
      );
      await capture("draft");
      const errors = (
        await new AxeBuilder({ page })
          .include('[data-slot="cash-detail"]')
          .analyze()
      ).violations.filter((v) =>
        ["critical", "serious"].includes(v.impact ?? ""),
      );
      expect(errors.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual(
        [],
      );
      if (width < 640) {
        await button("Expand sheet").click();
        await expect(button("Collapse sheet")).toBeVisible();
      }
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect(page.locator(".reserve-held")).toBeFocused();
      await page.reload();
      await expect(page.locator(".verdict")).toContainText("$800");
      await expect(dialog).toHaveCount(0);
      expect(unexpected).toEqual([]);
    },
  );
}
test("same day payment after rent and a full advance produce a truthful draft", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await drag(page, 12);
  await page.locator(".breach-label").click();
  const dialog = page.getByRole("dialog", { name: "Cash details" });
  await expect(dialog).toContainText("clears that day");
  await dialog.getByRole("slider", { name: "Invoice advance" }).press("End");
  await dialog.getByRole("button", { name: "Draft client message" }).click();
  await expect(dialog.locator(".draft")).toContainText("€3,000");
  await expect(dialog.locator(".draft")).not.toContainText("€0");
});

test.describe("Touch controls", () => {
  test.use({ hasTouch: true, viewport: { width: 360, height: 740 } });
  test("a chart tap leaves no hover card and a single undo reverses a slider drag", async ({
    page,
  }) => {
    await page.goto("/");
    await drag(page);
    const label = page.locator(".breach-label");
    await label.tap();
    const dialog = page.getByRole("dialog", { name: "Cash details" });
    await expect(dialog).toContainText("$1,100 below reserve");
    await expect(page.locator(".track [role=tooltip]")).toHaveCount(0);
    const knob = dialog.locator("[data-slot=slider-thumb]");
    await expect(knob).toBeInViewport();
    // A visible thumb can still be moving with the opening drawer.
    // Wait for it to settle and receive pointer events before measuring.
    await knob.click({ trial: true });
    const box = (await knob.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    expect(x).toBeGreaterThanOrEqual(36);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(180, y, { steps: 12 });
    await page.mouse.up();
    await expect(dialog).toContainText("Reserve held");
    await dialog.getByRole("button", { name: "Close cash details" }).tap();
    await page.getByRole("button", { name: "Undo", exact: true }).tap();
    await expect(label).toHaveText("Mar 12 · −$300");
    await expect(page.locator(".timeline dl")).not.toContainText("Advance");
    await expect(page.getByRole("slider", { name: "Invoice date" })).toHaveAttribute(
      "aria-valuenow",
      "19",
    );
  });
});

test("an exchange rate edit changes the minimum and early shortfalls have no false remedy", async ({
  page,
}) => {
  await page.goto("/");
  await drag(page);
  const rate = page.getByLabel("USD per EUR");
  await rate.fill("1");
  await rate.press("Enter");
  await page.locator(".breach-label").click();
  const dialog = page.getByRole("dialog", { name: "Cash details" });
  const slider = dialog.getByRole("slider", { name: "Invoice advance" });
  for (let i = 0; i < 2; i++) await slider.press("PageUp");
  await expect(slider).toHaveAttribute("aria-valuetext", "€1,000");
  await expect(dialog).toContainText("$100 below reserve");
  await dialog.getByRole("button", { name: "Use €1,100 minimum" }).click();
  await expect(dialog).toContainText("Reserve held");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  const reserve = page.getByLabel("Minimum reserve");
  await reserve.fill("3500");
  await reserve.press("Enter");
  await page.locator(".breach-label").click();
  await expect(dialog).toContainText("opening balance");
  await expect(dialog).toContainText("can’t cover");
  await expect(slider).toHaveCount(0);
});
