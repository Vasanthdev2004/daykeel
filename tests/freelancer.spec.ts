import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { layout } from "../src/lib/layout-language";

// Opt in only. Four live generations over fictional cases.
const live = process.env.DAYKEEL_LIVE_FREELANCER === "1";
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const ledger = (page: Page) =>
  page.evaluate(
    () => JSON.parse(localStorage.getItem("what-if.demo.v1")!).Personal.ledger,
  );

async function importCsv(page: Page, file: string, renewal = false) {
  if (renewal) {
    await page
      .locator(".inspector")
      .getByText("Import CSV", { exact: true })
      .click();
  } else {
    await button(page, "Import CSV").click();
  }
  const modal = page.getByRole("dialog");
  await modal
    .locator("input[type=file]")
    .setInputFiles("examples/freelancer/" + file);
  await button(
    page,
    renewal ? "Import 1 transaction" : "Import 4 transactions",
  ).click();
  await expect(modal).toBeHidden();
}

async function ask(page: Page, question: string) {
  await page.getByLabel("Ask a follow-up").fill(question);
  const pending = page.waitForResponse(
    (r) => r.url().endsWith("/api/generate"),
    { timeout: 95000 },
  );
  await button(page, "Ask").click();
  const response = await pending;
  expect(response.status()).toBe(200);
  await expect(page.locator("article.finance")).toHaveAttribute(
    "data-layout-phase",
    "ready",
    { timeout: 95000 },
  );
  await expect(button(page, "Retry")).toHaveCount(0);
}

async function noDraft(page: Page) {
  await expect(page.locator(".draft")).toHaveCount(0);
  await expect(
    page.getByRole("button", {
      name: "Copy draft",
      exact: true,
      disabled: false,
    }),
  ).toHaveCount(0);
}

test("an unconfirmed cap pauses the previous draft until terms are reviewed", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2027-04-01T12:00:00Z"));
  await page.goto("/");
  await importCsv(page, "01-project.csv");
  await page.locator('[data-sidebar-row="timing"] button').first().click();
  await button(page, "Two weeks late").click();
  await button(page, "Try $400 early").click();
  await expect(page.locator(".draft")).toContainText("$400");
  const saved = () =>
    page.evaluate(() => localStorage.getItem("what-if.demo.v1"));
  const before = await saved();
  let fail = true;
  await page.route("**/api/generate", (route) => {
    if (fail) return route.fulfill({ status: 502 });
    const content = layout("collection");
    return route.fulfill({
      contentType: "text/event-stream",
      body:
        "data: " +
        JSON.stringify({ choices: [{ delta: { content } }] }) +
        "\n\ndata: [DONE]\n\n",
    });
  });
  const send = async (q: string) => {
    await page.getByLabel("Ask a follow-up").fill(q);
    await button(page, "Ask").click();
    await expect(button(page, "Retry")).toBeVisible();
    await noDraft(page);
    expect(await saved()).toBe(before);
    await button(page, "Dismiss message").click();
    await noDraft(page);
  };
  await send("My client can only advance $300. Why?");
  await button(page, "Keep previous terms").click();
  await expect(page.locator(".draft")).toBeVisible();
  fail = false;
  await send("The client can only advance $200 or $300. Explain why.");
  const cap = page.getByRole("textbox", { name: "Client cap", exact: true });
  await cap.fill("300");
  await cap.press("Enter");
  await expect(page.locator(".verdict")).toContainText("−$100");
  await noDraft(page);
  await button(page, "Remove cap").click();
  await button(page, "Try $400 early").click();
  await expect(page.locator(".draft")).toContainText("$400");
});

async function capture(page: Page, name: string) {
  await page.mouse.move(2, 2);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: "test-results/freelancer-" + name + ".png",
    animations: "disabled",
  });
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect
    .soft(
      violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .flatMap((v) => v.nodes.map((n) => [v.id, n.html, n.failureSummary])),
    )
    .toEqual([]);
  expect(
    await page
      .locator("article.finance")
      .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
}

for (const trial of [
  {
    month: "April",
    project: "01-project.csv",
    renewal: "02-new-renewal.csv",
    due: "2027-04-19",
    early: "$400",
    revised: "$650",
    oneLess: "$399.99",
    limit: "500",
    gap: "$150",
    closing: "$1,750",
    terms: "$400 by Apr 11, 2027 and $2,000 on Apr 19, 2027",
    width: 1440,
    theme: "dark",
  },
  {
    month: "May",
    project: "03-project.csv",
    renewal: "04-new-renewal.csv",
    due: "2027-05-17",
    early: "$270",
    revised: "$660",
    oneLess: "$269.99",
    limit: "450",
    gap: "$210",
    closing: "$2,540",
    terms: "$270 by May 9, 2027 and $2,930 on May 17, 2027",
    width: 390,
    theme: "light",
  },
]) {
  test(
    trial.month +
      " invoice respects the client limit through a renewal, undo and reload",
    async ({ page }) => {
      if (live) test.setTimeout(220_000);
      const prompts: string[] = [];
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.clock.setFixedTime(new Date("2027-04-01T12:00:00Z"));
      await page.addInitScript((theme) => {
        localStorage.setItem(
          "what-if.preferences.v1",
          JSON.stringify({ theme }),
        );
      }, trial.theme);
      await page.route("**/api/generate", (route) => {
        const body = route.request().postDataJSON();
        prompts.push(body.question);
        expect(body.selection.provider).toBe("codex");
        expect(JSON.stringify(body)).not.toMatch(
          /Software renewal|Equipment|Lease|Client invoice|2027-0[45]|limits|transactions/i,
        );
        if (live) return route.continue();
        const content = layout("collection");
        return route.fulfill({
          contentType: "text/event-stream",
          body:
            "data: " +
            JSON.stringify({ choices: [{ delta: { content } }] }) +
            "\n\ndata: [DONE]\n\n",
        });
      });
      const draft = page.locator(".draft");
      const verdict = page.locator(".verdict");
      const cap = page.getByRole("textbox", {
        name: "Client cap",
        exact: true,
      });
      const initial = button(page, "Try " + trial.early + " early");
      const revised = "Try " + trial.revised + " early";
      const checkLimit = async () => {
        await expect(cap).toHaveValue(trial.limit);
        await expect(verdict).toContainText(trial.gap);
        await expect(page.getByLabel("Scenario payment date")).toHaveValue(
          trial.due,
        );
        await expect(
          page.getByRole("button", {
            name: revised,
            exact: true,
            disabled: false,
          }),
        ).toHaveCount(0);
        await noDraft(page);
      };

      await page.goto("/");
      await importCsv(page, trial.project);
      const late = "What if my client pays 2 weeks late?";
      await ask(page, late);
      await expect(verdict).toContainText("−" + trial.early);
      await initial.click();
      await expect(draft).toContainText(trial.terms);
      await button(page, "Pin decision").click();
      await importCsv(page, trial.renewal, true);
      await expect(page.locator(".notice")).toContainText(
        "Saved answer changed",
      );
      await noDraft(page);
      await button(page, revised).click();
      await expect(draft).toContainText(trial.revised);
      await expect(page.locator(".final")).toContainText(trial.closing);
      const saved = await ledger(page);
      expect(saved.transactions).toHaveLength(5);

      const limit =
        "The client can only advance $" +
        trial.limit +
        ". Explain why that does or does not work.";
      await ask(page, limit);
      await checkLimit();
      await button(page, "Unpin decision").click();
      await expect(button(page, "Pin decision")).toBeVisible();
      await checkLimit();
      await button(page, "Undo").click();
      await expect(button(page, "Unpin decision")).toBeVisible();
      await checkLimit();
      await page.reload();
      await checkLimit();
      expect(await ledger(page)).toEqual(saved);

      if (trial.width === 390)
        await page.setViewportSize({ width: 390, height: 844 });
      const skip = button(page, "Test without renewal");
      await skip.scrollIntoViewIfNeeded();
      await capture(page, trial.width + "-cap");
      await skip.click();
      await initial.click();
      await expect(draft).toContainText(trial.terms);
      await expect(draft).not.toContainText(
        /lease|equipment|software|renewal|reserve|balance/i,
      );
      await expect(button(page, "Copy draft")).toBeEnabled();
      await draft.scrollIntoViewIfNeeded();
      await capture(page, trial.width + "-valid");
      await button(page, "Try " + trial.oneLess).click();
      await expect(verdict).toContainText("−$0.01");
      await noDraft(page);
      await initial.click();
      await expect(draft).toContainText(trial.terms);
      await button(page, "Restore renewal").click();
      await checkLimit();
      expect(await ledger(page)).toEqual(saved);
      expect(prompts).toEqual([late, limit]);
      expect(errors).toEqual([]);
    },
  );
}
