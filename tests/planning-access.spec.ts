import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page, type TestInfo } from "@playwright/test";

async function audit(page: Page, info: TestInfo, name: string) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.allSettled(
      document
        .getAnimations()
        .filter(
          (a) =>
            a.playState === "running" &&
            a.effect?.getComputedTiming().iterations !== Infinity,
        )
        .map((a) => a.finished),
    );
  });
  await page.screenshot({ path: info.outputPath(name + ".png") });
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect
    .soft(
      violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .flatMap(({ id, nodes }) =>
          nodes.map((n) => [id, n.html, n.failureSummary]),
        ),
      name + " accessibility",
    )
    .toEqual([]);
  expect
    .soft(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
      name + " fits viewport",
    )
    .toBe(true);
}

for (const theme of ["dark", "light"]) {
  for (const width of [390, 1440]) {
    test(`Personal planning accessibility · ${width}px ${theme}`, async ({
      page,
    }, info) => {
      const button = (name: string) =>
        page.getByRole("button", { name, exact: true });
      async function open(name: string) {
        if (width === 390) await page.getByLabel("Ask a follow-up").focus();
        await page
          .getByRole("button", { name: /^Switch decision · / })
          .press("Enter");
        await page
          .getByRole("menuitemradio", { name, exact: true })
          .press("Enter");
      }
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await page.addInitScript(
        (value) =>
          localStorage.setItem(
            "what-if.preferences.v1",
            JSON.stringify({ theme: value }),
          ),
        theme,
      );
      await page.route("**/api/generate", (route) => route.abort());
      await page.route("**/api/rates", (route) => route.abort());
      await page.goto("/");
      await expect(page.locator("article.finance")).toHaveAttribute(
        "data-layout-phase",
        "ready",
      );
      await expect
        .poll(() =>
          page
            .locator("html")
            .evaluate((root) => root.classList.contains("dark")),
        )
        .toBe(theme === "dark");
      if (width === 390) {
        await button("Composer actions").press("Enter");
        await page.getByRole("menuitem", { name: "Import CSV" }).press("Enter");
      } else await button("Import CSV").press("Enter");
      await button("Try sample CSV").press("Enter");
      await button("Import 5 transactions").press("Enter");
      await expect(page.locator(".final")).toContainText("$2,780");

      await open("Future plans");
      await page.getByLabel("Rate change (%)").fill("-5");
      await button("Apply to scenario").press("Enter");
      await expect(page.locator(".final")).toContainText("$2,626");
      await page.getByText(/Rate assumptions ·/).press("Enter");
      await expect(
        page.getByRole("list", { name: "Original and scenario rates" }),
      ).toBeVisible();
      await audit(page, info, "future-plans");

      await open("Spending analysis");
      await page.getByRole("combobox", { name: "Spending status" }).click();
      await page.getByRole("option", { name: "Planned", exact: true }).click();
      await expect(
        page.getByRole("table", { name: "Spending by merchant" }),
      ).toContainText("Software renewal");
      await audit(page, info, "spending");

      await open("Subscriptions");
      await button("Skip Software renewal in this scenario").press("Enter");
      await expect(page.locator("article.finance dt").first()).toHaveText(
        "Proposed savings",
      );
      await expect(
        page.getByText("None scheduled", { exact: true }),
      ).toBeVisible();
      await audit(page, info, "subscriptions");
      if (width === 390) {
        await button("Show inspector").click();
        await expect(
          page.getByText("Exchange rates", { exact: true }),
        ).toBeVisible();
        await audit(page, info, "personal-inspector");
        await button("Close inspector").press("Enter");
      }
      await button("Add recurring bill").press("Enter");
      const form = page.getByRole("dialog", { name: "Add recurring bill" });
      await form.getByLabel("Merchant name").fill("Electricity");
      await form.getByLabel("Amount per charge").fill("35");
      await form.getByLabel("First due date").fill("2099-01-31");
      await form.getByRole("button", { name: /Bill currency/ }).press("Enter");
      await page.getByLabel("Search currencies").fill("EUR");
      await page.getByRole("option", { name: "EUR", exact: true }).click();
      await form.getByLabel("Assumed USD per EUR").fill("1.10");
      await expect(button("Preview schedule")).toBeEnabled();
      await audit(page, info, "recurring-bill");
    });
  }
}
