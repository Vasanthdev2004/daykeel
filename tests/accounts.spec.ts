import { expect, test, type Page } from "@playwright/test";
import { blocks, layout, validate } from "../src/lib/layout-language";
import { captureStreams } from "./capture-streams";
import type { Decision } from "../src/lib/tools";
import { AxeBuilder } from "@axe-core/playwright";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const modal = (page: Page) =>
  page.getByRole("dialog", { name: "Accounts and transfers" });
const state = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("what-if.demo.v1")!));
async function start(page: Page) {
  await page.goto("/");
  await button(page, "Switch to Personal").click();
  await expect(
    page.getByText("Start your personal ledger", { exact: true }),
  ).toBeVisible();
}
async function create(
  page: Page,
  currency = "USD",
  opening = "500",
  reserve = "450",
) {
  const m = modal(page);
  await m.getByRole("button", { name: "Add account" }).click();
  await m.getByLabel("Account name").fill("Savings");
  if (currency !== "USD") {
    await m.getByRole("button", { name: "Currency · USD" }).click();
    await page.getByLabel("Search currencies").fill(currency);
    await page.getByRole("option", { name: currency, exact: true }).click();
  }
  await m.getByLabel("Opening balance").fill(opening);
  await m.getByLabel("Reserve").fill(reserve);
  await m.getByRole("button", { name: "Create account" }).click();
  await expect(m.getByRole("button", { name: /Savings/ })).toBeVisible();
}
test("two currencies, atomic transfers, statements and a reopened reconciliation", async ({
  page,
}) => {
  await start(page);
  const original = await state(page);
  const m = modal(page);
  await button(page, "Accounts and transfers").click();
  await create(page, "EUR");
  await m.getByText("Transfers", { exact: true }).click();
  await m.getByLabel("Amount sent").fill("100");
  await m.getByLabel("Amount received").fill("112.50");
  await m.getByLabel("Withdrawal date").fill("2025-03-11");
  await m.getByLabel("Deposit date").fill("2025-03-13");
  await button(page, "Plan transfer").click();
  await expect(m.getByText("Settle both")).toBeVisible();
  await m.getByText("Reconcile", { exact: true }).click();
  await m.getByLabel("Statement date").fill("2025-03-12");
  await m.getByLabel("Closing balance").fill("400");
  await expect(m.getByText("−€100", { exact: true })).toBeVisible();
  await expect(button(page, "Mark reconciled")).toBeDisabled();
  await m.getByText("Transfers", { exact: true }).click();
  await m.getByText("Settle both").click();
  await expect(m.getByText("Settled", { exact: true })).toBeVisible();
  await m.getByText("Reconcile", { exact: true }).click();
  await m.getByLabel("Statement date").fill("2025-03-12");
  await m.getByLabel("Closing balance").fill("400");
  await button(page, "Mark reconciled").click();
  await expect(m.getByText("Saved statements")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".verdict")).toContainText("Reserve at risk");
  await page.reload();
  await expect(page.locator(".verdict")).toContainText("Reserve at risk");
  const saved = await state(page);
  expect(saved.Studio).toEqual(original.Studio);
  expect(saved.Household).toEqual(original.Household);
  expect(saved.Personal.ledger.statements[0].closing).toBe("40000n");
  expect(saved.otherAccounts[0].ledger.transactions[0].amount).toBe("11250n");
  await button(page, "Accounts and transfers").click();
  await expect(m).toContainText("Reconciled Mar 12, 2025");
  await m.getByRole("button", { name: /Main account/ }).click();
  await expect(page.locator(".final")).toContainText("$112.50");
  await button(page, "Accounts and transfers").click();
  await m.getByRole("button", { name: /Savings/ }).click();
  const opening = page.locator(".inspector").getByLabel("Opening balance");
  await opening.fill("501");
  await opening.press("Enter");
  await button(page, "Cancel").click();
  await expect(opening).toHaveValue("500");
  await opening.fill("502");
  await opening.press("Enter");
  await button(page, "Reopen and save").click();
  await button(page, "Reconcile").click();
  await expect(m.getByText("Needs review")).toBeVisible();
  await m.getByText("Needs review").click();
  await expect(m.getByText("−€2", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await button(page, "Undo").click();
  await expect(opening).toHaveValue("500");
});

test("match imported transfers once, unlink and undo as a pair", async ({
  page,
}) => {
  await start(page);
  async function statement(amount: string) {
    await page
      .locator('[data-sidebar="sidebar"]:visible')
      .getByText("Import CSV")
      .click();
    await page.locator("input[type=file]").setInputFiles({
      name: "bank.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        "Date,Description,Amount,Currency,Status,Type\n2025-04-10,Internal transfer," +
          amount +
          ",USD,settled,transfer",
      ),
    });
    await expect(button(page, "Import 0 transactions")).toBeDisabled();
    await page.getByRole("checkbox", { name: /Include transfers/ }).click();
    await button(page, "Import 1 transaction").click();
    await expect(page.getByRole("dialog")).toBeHidden();
  }
  await statement("100");
  await button(page, "Accounts and transfers").click();
  await create(page);
  await page.keyboard.press("Escape");
  await statement("-100");
  await button(page, "Accounts and transfers").click();
  const m = modal(page);
  await expect(m.getByText("$500", { exact: true })).toBeVisible();
  await m.getByText("Transfers", { exact: true }).click();
  await expect(m.getByText(/Possible matches/)).toBeVisible();
  await button(page, "Link entries").click();
  await expect(button(page, "Unlink")).toBeVisible();
  const linked = await state(page);
  const tx = linked.Personal.ledger.transactions;
  expect(tx).toHaveLength(1);
  expect(tx[0].transferId).toBeTruthy();
  expect(linked.otherAccounts[0].ledger.transactions[0].transferId).toBe(
    tx[0].transferId,
  );
  await button(page, "Unlink").click();
  await expect(m.getByText(/Unmatched in/)).toBeVisible();
  await page.keyboard.press("Escape");
  await button(page, "Undo").click();
  await expect.poll(() => state(page)).toEqual(linked);
  await page.reload();
  await page.locator('[data-sidebar-row="accounts"] button').first().click();
  await expect(page.locator("article")).toContainText("Statement check");
  await expect(page.locator("article")).toContainText("Account balances");
  await expect(page.locator("article")).toContainText("$500");
});

for (const theme of ["dark", "light"])
  for (const width of [390, 1440])
    test(
      "Accounts keyboard and accessibility " + width + " " + theme,
      async ({ page }, info) => {
        test.setTimeout(50000);
        await page.setViewportSize({ width, height: 900 });
        await page.addInitScript(
          (theme) =>
            localStorage.setItem(
              "what-if.preferences.v1",
              JSON.stringify({ theme }),
            ),
          theme,
        );
        await page.goto("/");
        await expect(page.locator("article.finance")).toBeVisible();
        await page.keyboard.press("Control+k");
        await page.getByText("Manage accounts", { exact: true }).click();
        const m = modal(page);
        await create(page);
        async function audit(name: string) {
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
                .filter(
                  (v) => v.impact === "critical" || v.impact === "serious",
                )
                .flatMap((v) =>
                  v.nodes.map((n) => [v.id, n.html, n.failureSummary]),
                ),
              name,
            )
            .toEqual([]);
          expect
            .soft(
              await m.evaluate((m) => m.scrollWidth <= m.clientWidth + 1),
              name,
            )
            .toBe(true);
        }
        await audit("accounts");
        await m.getByText("Transfers", { exact: true }).press("Enter");
        await audit("transfers");
        await m.getByText("Reconcile", { exact: true }).press("Enter");
        await m.getByLabel("Closing balance").fill("500");
        await button(page, "Mark reconciled").press("Enter");
        await expect(m.getByText("Saved statements")).toBeVisible();
        await audit("statement");
      },
    );

test("account picker isolates generated statements and keeps names and amounts local", async ({
  page,
}) => {
  const payloads: Record<string, unknown>[] = [];
  await page.route("**/api/generate", (route) => {
    payloads.push(route.request().postDataJSON());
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
  await start(page);
  await button(page, "Accounts and transfers").click();
  await create(page);
  await page.keyboard.press("Escape");
  await page.getByLabel("Ask a follow-up").fill("Reconcile my statements");
  await button(page, "Ask").click();
  const article = page.locator("article.finance");
  await expect(
    article.getByText("Statement check", { exact: true }),
  ).toBeVisible();
  await expect(article.getByLabel("Closing balance")).toBeVisible();
  await article.getByLabel("Closing balance").fill("500");
  await article.getByRole("button", { name: "Mark reconciled" }).click();
  await expect(article).toContainText("Saved statements");
  expect(Object.keys(payloads[0]).sort()).toEqual([
    "account",
    "question",
    "selection",
  ]);
  expect(JSON.stringify(payloads)).not.toMatch(/Savings|Main account|50000n/);
  await button(page, "Switch account · Savings · USD").click();
  await page.getByRole("menuitemradio", { name: /Main account/ }).click();
  await expect(article).toContainText("Start your personal ledger");
  await button(page, "Switch account · Main account · USD").click();
  await page.getByRole("menuitemradio", { name: /Savings/ }).click();
  await expect(article).toContainText("Saved statements");
  expect(payloads.length).toBe(1);
});

test("live Codex and FX price a planned expense, match transfers and reconcile in a generated layout", async ({
  page,
}) => {
  const model = process.env.WHAT_IF_LIVE_CODEX_MODEL;
  test.skip(
    !model ||
      process.env.WHAT_IF_LIVE_FULL !== "1" ||
      process.env.WHAT_IF_LIVE_RATES !== "1",
    "Requires two live Codex requests and one real Frankfurter quote.",
  );
  test.setTimeout(255000);
  const calls: unknown[] = [],
    lookups: unknown[] = [],
    errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (r.url().endsWith("/api/generate")) calls.push(r.postDataJSON());
    if (r.url().endsWith("/api/rates")) lookups.push(r.postDataJSON());
  });
  await start(page);
  const original = await state(page);
  const m = modal(page);
  const article = page.locator("article.finance");
  const decision = async () => {
    const { active, tools } = (await state(page)).Personal;
    return tools.find((t: Decision) => t.id === active) as Decision;
  };
  async function importStatement(path: string, count: number) {
    await page
      .locator('[data-sidebar="sidebar"]:visible')
      .getByText("Import CSV", { exact: true })
      .click();
    await page.locator("input[type=file]").setInputFiles(path);
    await page.getByRole("checkbox", { name: /Include transfers/ }).click();
    await button(page, "Import " + count + " transactions").click();
    await expect(page.getByRole("dialog")).toBeHidden();
  }
  await importStatement("public/example-checking-usd.csv", 5);
  await expect(article.locator(".verdict")).toContainText("Rate needed");
  expect(lookups).toEqual([]);
  const response = page.waitForResponse((r) => r.url().endsWith("/api/rates"));
  await page.getByRole("switch", { name: "Automatic rates" }).click();
  const rateResponse = await response;
  expect(rateResponse.status()).toBe(200);
  const pair = { base: "EUR", quote: "USD", date: "2025-03-24" };
  expect(lookups).toEqual([{ requests: [pair] }]);
  const { quotes } = await rateResponse.json();
  expect(quotes).toHaveLength(1);
  const [q] = quotes;
  expect(q).toMatchObject({ ...pair, source: "Frankfurter" });
  expect(q.observed <= pair.date).toBe(true);
  const [whole, part = ""] = String(q.rate).split(".");
  const divisor = 10n ** BigInt(part.length);
  const cost = (3500n * BigInt(whole + part) + divisor / 2n) / divisor;
  const projected = 59325n - cost;
  const close = (Number(projected) / 100).toFixed(2).replace(/\.00$/, "");
  await expect(article.locator(".final")).toContainText("$" + close);
  const rail = (await state(page)).Personal.ledger.transactions.find(
    (r: { label: string }) => r.label === "Rail pass",
  );
  expect(rail.quote).toMatchObject({ source: q.source, observed: q.observed });
  expect(rail.quote.fetched).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  console.log("EUR/USD", q.rate, q.observed, "projected USD", close);
  await button(page, "Accounts and transfers").click();
  await create(page, "EUR", "0", "0");
  await page.keyboard.press("Escape");
  await importStatement("public/example-travel-eur.csv", 2);
  await expect(article.locator(".final")).toContainText("€350");
  await button(page, "Accounts and transfers").click();
  await m.getByText("Transfers", { exact: true }).click();
  await button(page, "Link entries").click();
  await expect(button(page, "Unlink")).toBeVisible();
  await page.keyboard.press("Escape");
  await button(page, "Switch account · Savings · EUR").click();
  await page.getByRole("menuitemradio", { name: /Main account/ }).click();
  const linked = await state(page);
  const checking = linked.Personal.ledger;
  const savings = linked.otherAccounts[0].ledger;
  expect(checking.transactions).toHaveLength(5);
  expect(savings.transactions).toHaveLength(2);
  const debit = checking.transactions[2];
  expect(debit).toMatchObject({
    amount: "-40000n",
    status: "settled",
    currency: "USD",
  });
  expect(debit.transferId).toBeTruthy();
  expect(savings.transactions[0]).toMatchObject({
    transferId: debit.transferId,
    amount: "36000n",
    currency: "EUR",
    status: "settled",
  });
  expect(linked.Personal.active).toBe("purchase");
  expect((await decision()).generated).toBe(false);
  expect(calls).toEqual([]);
  const streams = await captureStreams(page);
  async function ask(question: string, previous?: string) {
    const index = calls.length;
    const pending = page.waitForResponse(
      (r) => r.url().endsWith("/api/generate"),
      { timeout: 100000 },
    );
    await page.getByLabel("Ask a follow-up").fill(question);
    await button(page, "Ask").click();
    const result = await pending;
    expect(result.status()).toBe(200);
    expect(calls[index]).toEqual({
      selection: { provider: "codex", model },
      account: "personal",
      question,
      ...(previous ? { previous } : {}),
    });
    const { stream, chunks, previews, firstMs, doneMs } =
      await streams.evaluate((list, i) => list[i], index);
    expect(stream.trim()).toMatch(/data: \[DONE\]$/);
    const code = stream
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data: {"))
      .map((line) => JSON.parse(line.slice(6)).choices[0].delta.content)
      .join("");
    console.log(question, { chunks, previews, firstMs, doneMs }, code);
    const merged = validate(code, previous);
    expect(merged).toBeTruthy();
    await expect
      .poll(decision)
      .toMatchObject({ generated: true, code: merged, lastPrompt: question });
    await expect(article).toHaveAttribute("data-layout-phase", "ready");
    await expect(button(page, "Retry")).toHaveCount(0);
    return merged!;
  }
  const first = await ask("Show me the balances of all my accounts.");
  expect(first).toContain(blocks.accounts);
  await expect(
    article.getByText("Account balances", { exact: true }),
  ).toBeVisible();
  await expect(article).toContainText("$593.25");
  await expect(article).toContainText("€350");
  const edited = await ask(
    "Keep all account balances visible and add a statement check to reconcile the active account.",
    first,
  );
  expect(edited).toContain(blocks.accounts);
  expect(edited).toContain(blocks.reconcile);
  await expect(
    article.getByText("Statement check", { exact: true }),
  ).toBeVisible();
  const mark = article.getByRole("button", { name: "Mark reconciled" });
  await article.getByLabel("Statement date").fill("2025-03-31");
  await article.getByLabel("Closing balance").fill(close);
  await expect(mark).toBeDisabled();
  await article.getByLabel("Closing balance").fill("593.25");
  await expect(mark).toBeEnabled();
  await mark.click();
  await expect(article).toContainText("Saved statements");
  await page.screenshot({ path: "test-results/live-accounts.png" });
  await button(page, "Switch account · Main account · USD").click();
  await page.getByRole("menuitemradio", { name: /Savings/ }).click();
  await expect(article.locator(".final")).toContainText("€350");
  await expect(article).not.toContainText("Statement check");
  expect((await state(page)).Personal.ledger).toEqual(savings);
  await button(page, "Switch account · Savings · EUR").click();
  await page.getByRole("menuitemradio", { name: /Main account/ }).click();
  await expect(article).toContainText("Saved statements");
  await page.reload();
  await expect(article).toContainText("Reconciled Mar 31, 2025");
  await expect(article.locator(".final")).toContainText("$" + close);
  const saved = await state(page);
  expect(saved.Personal.ledger.statements).toMatchObject([
    { date: "2025-03-31", closing: "59325n" },
  ]);
  expect(saved.Personal.ledger.transactions).toEqual(checking.transactions);
  expect(saved.otherAccounts[0].ledger).toEqual(savings);
  expect(saved.Studio).toEqual(original.Studio);
  expect(saved.Household).toEqual(original.Household);
  expect((await decision()).code).toBe(edited);
  expect(lookups).toHaveLength(1);
  expect(calls).toHaveLength(2);
  expect(errors).toEqual([]);
});
