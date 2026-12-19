import { expect, test } from "@playwright/test";

test.describe("Mobile composer", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test("typing expands in place, filters prompts, and keeps the cursor through a menu visit", async ({
    page,
  }, info) => {
    const requests: string[] = [];
    await page.route("**/api/generate", (route) => {
      requests.push(route.request().url());
      return route.abort();
    });
    await page.goto("/");
    const form = page.locator('[data-slot="composer-host"] form');
    const editor = page.getByLabel("Ask a follow-up");
    const actions = page.getByRole("button", { name: "Composer actions" });
    const suggestions = page.getByRole("group", {
      name: "Suggested questions",
    });
    const menu = page.getByRole("menu", { name: "Composer actions" });
    await expect(form).toHaveAttribute("data-compact", "true");
    await expect(editor).toHaveAttribute("placeholder", "Edit the plan…");
    await page.evaluate(() => document.fonts.ready);
    expect((await form.boundingBox())!.height).toBeLessThan(60);
    await page.screenshot({ path: info.outputPath("idle.png") });
    await actions.tap();
    await expect(menu).toBeInViewport({ ratio: 1 });
    await expect(
      menu.getByRole("menuitem", { name: "Import CSV" }),
    ).toBeVisible();
    await expect(
      menu.locator('[aria-hidden][class*="dropdown-glass"]'),
    ).toHaveCSS("transform", "none");
    await page.screenshot({ path: info.outputPath("actions.png") });
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await editor.tap();
    await page.keyboard.type("spend");
    await expect(editor).toHaveValue("spend");
    await expect(editor).toBeFocused();
    await expect(suggestions.getByRole("button")).toHaveCount(1);
    await expect(
      suggestions.getByRole("button", { name: "How much can I spend?" }),
    ).toBeVisible();
    await page.screenshot({ path: info.outputPath("matched.png") });
    await editor.press("Shift+Enter");
    await page.keyboard.insertText("in April");
    await expect(editor).toHaveValue("spend\nin April");
    await expect(suggestions).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Ask", exact: true }),
    ).toBeEnabled();
    await actions.press("ArrowDown");
    await expect(menu).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(actions).toBeFocused();
    await expect(editor).toHaveValue("spend\nin April");
    await editor.fill("");
    await expect(form).toHaveAttribute("data-compact", "true");
    await expect(suggestions.getByRole("button")).toHaveCount(3);
    expect(requests).toEqual([]);
  });

  test("reduced motion and large multi-line input stay inside a narrow phone", async ({
    page,
  }, info) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript(() =>
      localStorage.setItem(
        "what-if.preferences.v1",
        JSON.stringify({ theme: "light" }),
      ),
    );
    await page.setViewportSize({ width: 320, height: 726 });
    await page.goto("/");
    const editor = page.getByLabel("Ask a follow-up");
    await expect(editor).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: info.outputPath("small.png") });
    await editor.fill("Monthly budget ".repeat(30));
    const box = (await editor.boundingBox())!;
    expect(box.height).toBeGreaterThan(65);
    expect(box.height).toBeLessThanOrEqual(128);
    await page.getByRole("button", { name: "Composer actions" }).tap();
    await expect(
      page.getByRole("menuitem", { name: "All commands" }),
    ).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: info.outputPath("small-menu.png") });
    await page.getByRole("menuitem", { name: "Add sample bill" }).tap();
    await expect(
      page.getByRole("dialog", { name: "Add sample bill" }),
    ).toBeVisible();
    await expect(page.getByRole("menu")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(editor).toHaveValue("Monthly budget ".repeat(30));
  });
});
