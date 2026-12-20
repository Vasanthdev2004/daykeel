import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Locator } from "@playwright/test";
import { layout } from "../src/lib/layout-language";

for (const [width, height] of [
  [390, 844],
  [1440, 900],
  [539, 844],
  [1280, 720],
]) {
  for (const theme of ["dark", "light"]) {
    test(`decision flow ${width}x${height} ${theme}`, async ({
      page,
    }, info) => {
      await page.setViewportSize({ width, height });
      await page.addInitScript(
        (theme) =>
          localStorage.setItem(
            "what-if.preferences.v1",
            JSON.stringify({ theme }),
          ),
        theme,
      );
      const unexpected: string[] = [];
      page.on("pageerror", (error) => unexpected.push(error.message));
      await page.route("**/api/**", (route) => {
        unexpected.push(new URL(route.request().url()).pathname);
        return route.abort();
      });
      const button = (name: string | RegExp) =>
        page.getByRole("button", { name, exact: true });
      const surface = page.locator("article.finance");
      const draft = surface.locator(".draft");
      const preview = surface.locator('[data-slot="offer-chart"]');
      const outcome = surface.locator('[data-slot="offer-outcome"]');

      async function capture(step: string, action?: Locator) {
        await expect(surface).toHaveAttribute("data-layout-phase", "ready");
        if (action) await expect(action).toBeEnabled();
        await page.screenshot({
          path: info.outputPath(step + ".png"),
          animations: "disabled",
        });
        const overflow = await surface.evaluate((article) =>
          [
            document.documentElement,
            article.parentElement!,
            article,
            ...article.querySelectorAll(
              "[data-slot=card], [data-slot=counteroffer]",
            ),
          ]
            .filter((el) => el.scrollWidth > el.clientWidth)
            .map((el) => [
              el.tagName,
              el.className,
              el.scrollWidth,
              el.clientWidth,
            ]),
        );
        expect.soft(overflow, step + " horizontal overflow").toEqual([]);
        if (action) {
          await expect
            .soft(action, step + " primary action")
            .toBeInViewport({ ratio: 1, timeout: 500 });
        }
        if (await preview.count()) {
          for (const item of [
            surface.locator("h1"),
            surface.getByRole("textbox", { name: "Client offer", exact: true }),
            outcome,
          ]) {
            await expect
              .soft(item, step + " · " + item)
              .toBeInViewport({ ratio: 1, timeout: 500 });
          }
          const ticks = await preview
            .locator('[data-slot="offer-tick"]')
            .evaluateAll((nodes) =>
              nodes
                .map((node) => {
                  const { left, right } = node.getBoundingClientRect();
                  return { left, right, text: node.textContent };
                })
                .sort((a, b) => a.left - b.left),
            );
          for (const [i, tick] of ticks.entries()) {
            if (i)
              expect
                .soft(tick.left, step + " · " + tick.text)
                .toBeGreaterThanOrEqual(ticks[i - 1].right);
          }
        }
      }

      await page.goto("/");
      await expect(surface.locator(".timeline")).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await capture("01-opening");
      await expect(surface.locator(".timeline dl")).toBeInViewport({
        ratio: 1,
      });
      if (width < 768) await page.getByLabel("Ask a follow-up").focus();
      await button(/^Switch decision · /).press("Enter");
      await page
        .getByRole("menuitemradio", { name: "Late payment" })
        .press("Enter");
      const split = button(/Keep March 8 and split/);
      await capture("02-late", split);
      await split.press("Enter");
      await button("Try €1,000 split").press("Enter");
      const cap = page.getByRole("textbox", {
        name: "Client cap",
        exact: true,
      });
      await cap.fill("900");
      await cap.press("Tab");
      const early = page.getByRole("textbox", {
        name: "Early payment",
        exact: true,
      });
      await expect(early).toBeFocused();
      await expect(early).toHaveValue("900");
      const adjust = button("Find a cheaper camera");
      await capture("03-split", adjust);
      await page.keyboard.press("Tab");
      await expect(adjust).toBeFocused();
      await page.keyboard.press("Enter");
      const apply = button("Use ¥163,500");
      await capture("04-offer", apply);
      await expect(outcome).toContainText("$690");
      await expect(preview).toContainText("Mar 12 · $800");
      await apply.press("Enter");
      await expect(draft).toBeInViewport({ ratio: 1 });
      await expect(
        surface.locator("[data-slot=counteroffer]"),
      ).not.toContainText("€100 short");
      await capture("05-applied", button("Try ¥1 more"));
      const reserve = preview.locator('[data-series="reserve"]');
      const atLimit = await reserve.getAttribute("y1");
      await button("Try ¥1 more").press("Enter");
      await expect(preview).toContainText("Mar 12 · $799.99");
      await expect(outcome).toContainText("$799.99");
      await expect(draft).toBeHidden();
      await expect(reserve).toHaveAttribute("y1", atLimit!);
      await capture("05-boundary", button("Undo ¥1"));
      await button("Undo ¥1").press("Enter");

      await button(/Decision actions for/).click();
      await page
        .getByRole("menuitem", { name: "Pin decision", exact: true })
        .click();
      await button("Composer actions").click();
      await page.getByRole("menuitem", { name: "Add sample bill" }).click();
      await button("Confirm renewal").press("Enter");
      await expect(page.getByRole("dialog")).toBeHidden();
      await expect(draft).toBeHidden();
      const review = button("Review and use ¥130,500");
      await capture("06-renewal", review);
      await expect(outcome).toContainText("$580");
      await expect(preview).toContainText("Mar 9 · −€200");
      await expect(preview).toContainText("Mar 12 · $800");

      if (width === 390 || width === 1440) {
        const { violations } = await new AxeBuilder({ page })
          .include("article.finance")
          .analyze();
        expect
          .soft(
            violations
              .filter((v) => v.impact === "critical" || v.impact === "serious")
              .flatMap((v) =>
                v.nodes.map((n) => [v.id, n.html, n.failureSummary]),
              ),
          )
          .toEqual([]);
      }
      await review.press("Enter");
      await expect(draft).toBeVisible();
      await expect(surface.locator(".notice")).toBeHidden();
      await button("Show timeline").press("Enter");
      await expect(
        surface.locator(".timeline [data-slot=card-header]"),
      ).toBeInViewport({ ratio: 1 });
      expect(unexpected).toEqual([]);
    });
  }
}

test.describe("Touch review", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  test("keeping the previous price leaves a shortfall and no draft", async ({
    page,
  }, info) => {
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    const messages = [
      "Client pays the invoice late on March 19. Keep the camera date. Show an invoice split.",
      "They can only do €900. I can change cameras. What’s my budget?",
    ];
    let calls = 0;
    await page.route("**/api/generate", async (route) => {
      const content =
        calls++ === 0
          ? layout("split")
          : 'root = Decision([verdict, counter, chart])\ncounter = Counteroffer("purchase")\nsplit = null';
      await route.fulfill({
        contentType: "text/event-stream",
        body:
          "data: " +
          JSON.stringify({ choices: [{ delta: { content } }] }) +
          "\n\ndata: [DONE]\n\n",
      });
    });
    await page.goto("/");
    for (const question of messages) {
      await page.getByLabel("Ask a follow-up").fill(question);
      await button("Ask").tap();
      await expect(page.locator("h1")).toHaveText(question);
    }
    await button("Use ¥163,500").tap();
    await expect(page.locator(".draft")).toContainText("€900 by March 11");
    await button("Composer actions").tap();
    await page.getByRole("menuitem", { name: "Add sample bill" }).tap();
    await button("Confirm renewal").tap();
    await expect(page.getByRole("dialog")).toBeHidden();
    const keep = button("Keep current price");
    for (const element of [
      page.locator("h1"),
      page.getByLabel("Client offer"),
      button("Review and use ¥130,500"),
      keep,
    ]) {
      await expect(element).toBeInViewport({ ratio: 1 });
    }
    await page.screenshot({
      path: info.outputPath("touch-review.png"),
      animations: "disabled",
    });
    await keep.tap();
    await expect(page.locator(".notice")).toBeHidden();
    await expect(page.locator(".draft")).toHaveCount(0);
    await expect(page.locator("[data-slot=offer-outcome]")).toContainText(
      "current price of ¥163,500",
    );
    await expect(page.locator("[data-slot=offer-outcome]")).toContainText(
      "$580",
    );
    await button("Use ¥130,500").tap();
    await expect(page.locator(".draft")).toContainText("€2,100 on March 19");
    expect(calls).toBe(2);
  });
});
