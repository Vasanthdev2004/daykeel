import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page, type TestInfo } from "@playwright/test";

async function audit(page: Page, info: TestInfo, screen: string) {
  // Wait for the real font and panel entrance. Avoid measuring a transition
  // midway, where foreground and background are blended with the backdrop.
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
  await page.screenshot({ path: info.outputPath(screen + ".png") });
  const { violations } = await new AxeBuilder({ page }).analyze();
  await info.attach(screen + " axe", {
    body: JSON.stringify(violations, null, 2),
    contentType: "application/json",
  });
  const issues = violations.flatMap(({ id, impact, nodes }) =>
    impact === "critical" || impact === "serious"
      ? nodes.map(({ target, failureSummary, html }) => ({
          id,
          target,
          html,
          failureSummary,
        }))
      : [],
  );
  expect
    .soft(issues, screen + " serious and critical accessibility issues")
    .toEqual([]);
  expect
    .soft(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
      screen + " fits viewport",
    )
    .toBe(true);
}

for (const theme of ["dark", "light"] as const) {
  for (const phone of [true, false]) {
    test(
      "Personal ledger keyboard and accessibility · " +
        (phone ? "390px " : "desktop ") +
        theme,
      async ({ page }, info) => {
        test.setTimeout(45000);
        await page.setViewportSize(
          phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
        );
        await page.addInitScript(
          (value) =>
            localStorage.setItem(
              "what-if.preferences.v1",
              JSON.stringify({ theme: value }),
            ),
          theme,
        );
        let requests = 0;
        await page.route("**/api/generate", (route) => {
          requests++;
          return route.abort();
        });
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

        async function sidebar(name: string) {
          if (phone)
            await page.locator("[data-mobile-tab='decisions']").press("Enter");
          const menu = page.locator('[data-sidebar="sidebar"]:visible');
          const target = menu.getByRole("button", { name, exact: true });
          await expect(target).toBeVisible();
          await target.press("Enter");
          if (phone)
            await expect(
              page.getByRole("dialog", { name: "Decisions" }),
            ).toBeHidden();
        }
        await sidebar("Switch to Personal");
        await expect(
          page.getByText("Start your personal ledger", { exact: true }),
        ).toBeVisible();
        const empty = page.locator("article [data-slot=empty]").filter({
          hasText: "Start your personal ledger",
        });
        await expect(empty).toContainText("Entries are saved on this device.");
        if (phone) {
          for (const name of ["Import CSV", "Add transaction"]) {
            const action = empty.getByRole("button", { name, exact: true });
            await expect(action).toHaveCSS("height", "44px");
          }
        }
        await audit(page, info, "empty");
        await sidebar("Import CSV");
        const dialog = page.getByRole("dialog", {
          name: "Import CSV",
          exact: true,
        });
        await expect(dialog).toBeVisible();
        await dialog
          .getByRole("button", { name: "Try sample CSV" })
          .press("Enter");
        const confirm = dialog.getByRole("button", {
          name: "Import 5 transactions",
        });
        await expect(confirm).toBeEnabled();
        await audit(page, info, "preview");
        const mapped = dialog.getByRole("radio", {
          name: "Mapped transactions",
        });
        await mapped.press("ArrowRight");
        await expect(
          dialog.getByRole("table", { name: "Source rows" }),
        ).toBeVisible();
        await expect(
          dialog.getByRole("radio", { name: "Source rows" }),
        ).toBeFocused();
        await page.keyboard.press("ArrowLeft");
        await expect(mapped).toBeFocused();
        await page.keyboard.press("Tab");
        await expect(
          dialog.getByRole("checkbox", { name: "Select all new rows" }),
        ).toBeFocused();
        await page.keyboard.press("Tab");
        await expect(
          dialog.getByRole("checkbox", { name: "Include line 2" }),
        ).toBeFocused();
        await page.keyboard.press("Space");
        await expect(
          dialog.getByRole("button", { name: "Import 4 transactions" }),
        ).toBeEnabled();
        await page.keyboard.press("Space");
        await confirm.press("Enter");
        await expect(dialog).toBeHidden();
        await expect(page.locator("article.finance .verdict")).toBeVisible();
        await audit(page, info, "imported");
        await sidebar("Transactions");
        const list = page.getByRole("dialog", {
          name: "Transactions",
          exact: true,
        });
        await expect(list).toBeVisible();
        await expect(
          list.getByText("Studio deposit", { exact: true }),
        ).toBeVisible();
        await audit(page, info, "transactions");
        const search = list.getByRole("searchbox", {
          name: "Search transactions",
        });
        await search.press("r");
        await expect(search).toHaveValue("r");
        await expect(
          list.getByText("Studio deposit", { exact: true }),
        ).toBeHidden();
        await expect(
          list.getByText("Studio rent", { exact: true }),
        ).toBeVisible();
        await search.press("Backspace");
        await expect(
          list.getByText("Studio deposit", { exact: true }),
        ).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(list).toBeHidden();
        expect(requests).toBe(0);
      },
    );
  }
}
