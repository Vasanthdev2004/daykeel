import { expect, test, type Page } from "@playwright/test";
import { blocks, layout, validate } from "../src/lib/layout-language";
import { captureStreams } from "./capture-streams";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const state = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("what-if.demo.v1")!));

async function sample(page: Page) {
  await page.goto("/");
  await expect.poll(() => state(page)).toBeTruthy();
  const original = await state(page);
  await button(page, "Import CSV").click();
  const modal = page.getByRole("dialog");
  await modal.getByText("Try sample CSV", { exact: true }).click();
  await expect(button(page, "Import 5 transactions")).toBeEnabled();
  expect(await state(page)).toEqual(original);
  await page.screenshot({ path: "test-results/personal-import.png" });
  await button(page, "Import 5 transactions").click();
  await expect(page.locator(".final")).toContainText("$2,780");
  await expect.poll(async () => (await state(page)).current).toBe("Personal");
  const saved = await state(page);
  expect(saved.Studio).toEqual(original.Studio);
  expect(saved.Household).toEqual(original.Household);
  return saved;
}
async function switchTool(page: Page, id: string) {
  await page
    .locator('[data-sidebar-row="' + id + '"] button')
    .first()
    .click();
}
test("review, import, undo, scenario payment and protected spending across reload", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const saved = await sample(page);
  await button(page, "Undo").click();
  await expect
    .poll(async () => (await state(page)).Personal.ledger.transactions.length)
    .toBe(0);
  await sample(page);
  await page.reload();
  await expect(page.locator(".final")).toContainText("$2,780");
  await page.screenshot({ path: "test-results/personal-flow.png" });
  await page
    .locator(".inspector")
    .getByText("Import CSV", { exact: true })
    .click();
  await button(page, "Try sample CSV").click();
  await expect(button(page, "Import 0 transactions")).toBeDisabled();
  await button(page, "Cancel").click();
  await switchTool(page, "timing");
  await button(page, "Two weeks late").click();
  await expect(page.locator(".verdict")).toContainText("−$520");
  await expect(page.locator(".final")).toContainText("$2,780");
  await button(page, "Review changes").click();
  await expect(page.locator(".inspector")).toContainText("−$520");
  await expect(page.getByLabel("Scenario payment date")).toHaveValue(
    "2027-03-19",
  );
  await switchTool(page, "limit");
  await expect(page.locator(".tool")).toContainText("$2,500");
  await button(page, "Use limit").click();
  await expect(page.locator(".final")).toContainText("$280");
  await switchTool(page, "subscriptions");
  await button(page, "Skip Software renewal in this scenario").click();
  await expect(page.locator(".final")).toContainText("$3,000");
  await page.screenshot({ path: "test-results/personal-subscriptions.png" });
  await page.reload();
  await expect(
    button(page, "Restore Software renewal in this scenario"),
  ).toBeVisible();
  await switchTool(page, "purchase");
  await expect(page.locator(".final")).toContainText("$2,780");
  expect(
    (await state(page)).Personal.ledger.transactions.map(
      (r: { date: string }) => r.date,
    ),
  ).toEqual(
    saved.Personal.ledger.transactions.map((r: { date: string }) => r.date),
  );
  expect(errors).toEqual([]);
});

test("a manual bill changes only affected pins and a missing rate blocks until corrected", async ({
  page,
}) => {
  await sample(page);
  await button(page, "Pin decision").click();
  await switchTool(page, "subscriptions");
  await button(page, "Pin decision").click();
  await switchTool(page, "purchase");
  await page
    .locator(".inspector")
    .getByText("Add transaction", { exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Description", { exact: true }).fill("Hosting fee");
  await dialog.getByLabel("Date", { exact: true }).fill("2027-04-11");
  await dialog.getByRole("combobox", { name: "Type" }).click();
  await page.getByRole("option", { name: "Bill", exact: true }).click();
  await dialog.getByLabel("Amount", { exact: true }).fill("50.20");
  await page.screenshot({ path: "test-results/personal-bill.png" });
  await button(page, "Save transaction").click();
  await expect(page.locator(".notice")).toContainText("Hosting fee");
  await expect(page.locator(".notice")).toContainText("$2,780");
  await expect(page.locator(".notice")).toContainText("$2,729.80");
  await expect(
    page.locator('[data-sidebar-row="subscriptions"]').first(),
  ).not.toContainText("Changed");
  await button(page, "Mark reviewed").click();
  await page
    .locator(".inspector")
    .getByText("Client invoice", { exact: true })
    .click();
  await dialog.locator("#transaction-rate").fill("");
  await button(page, "Save transaction").click();
  await expect(page.locator(".verdict")).toContainText("Rate needed");
  await page
    .locator(".verdict")
    .getByText("Client invoice", { exact: true })
    .click();
  await dialog.locator("#transaction-rate").fill("1.00");
  await button(page, "Save transaction").click();
  await expect(page.locator(".final")).toContainText("$2,429.80");
  await page.reload();
  await expect(page.locator(".final")).toContainText("$2,429.80");
});
test("Personal layout requests carry only the prompt, selection and references and reject sample tools", async ({
  page,
}) => {
  const requests: Record<string, unknown>[] = [];
  await page.route("**/api/generate", (route) => {
    requests.push(route.request().postDataJSON());
    const code =
      requests.length === 1 ? layout("subscriptions") : layout("split");
    return route.fulfill({
      contentType: "text/event-stream",
      body:
        "data: " +
        JSON.stringify({ choices: [{ delta: { content: code } }] }) +
        "\n\ndata: [DONE]\n\n",
    });
  });
  await sample(page);
  for (const message of ["Show my subscriptions", "Try another view"]) {
    await page.getByLabel("Ask a follow-up").fill(message);
    await button(page, "Ask").click();
    await expect(
      button(page, "Skip Software renewal in this scenario"),
    ).toBeVisible();
  }
  await expect(button(page, "Retry")).toBeVisible();
  expect(Object.keys(requests[0]).sort()).toEqual([
    "account",
    "question",
    "selection",
  ]);
  expect(requests[1].previous).toBe(layout("subscriptions"));
  expect(JSON.stringify(requests)).not.toMatch(
    /Software renewal|3000|invoice,planned|Studio deposit/,
  );
});
test("Personal on mobile confirms a recurring suggestion once and retains it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await button(page, "Composer actions").click();
  await page.getByRole("menuitem", { name: "Import CSV" }).click();
  await page.locator("input[type=file]").setInputFiles({
    name: "ledger.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "Date,Description,Amount,Currency,Status\n2027-02-01,Payroll,800,USD,settled\n2027-02-02,Music,-12,USD,settled\n2027-03-02,Music,-12,USD,settled",
    ),
  });
  await expect(button(page, "Import 3 transactions")).toBeEnabled();
  await page.screenshot({ path: "test-results/personal-import-mobile.png" });
  await button(page, "Import 3 transactions").click();
  await expect(page.locator(".final")).toContainText("$776");
  await page.getByLabel("Ask a follow-up").focus();
  await page.getByRole("button", { name: /^Switch decision · .+/ }).click();
  await page.getByRole("menuitemradio", { name: "Subscriptions" }).click();
  await page.screenshot({ path: "test-results/personal-mobile.png" });
  await button(page, "Confirm renewal for Music").click();
  await expect(button(page, "Confirm renewal for Music")).toHaveCount(0);
  await expect(page.locator(".final")).toContainText("$764");
  await page.reload();
  await expect(button(page, "Skip Music in this scenario")).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});
test("live Codex streams a personal payment scenario then a subscriptions edit without seeing the statement", async ({
  page,
}) => {
  test.skip(
    process.env.WHAT_IF_LIVE_PERSONAL !== "1",
    "Uses two real Codex requests with fictional data.",
  );
  test.setTimeout(200000);
  const requests: Record<string, unknown>[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/api/generate")) requests.push(r.postDataJSON());
  });
  await sample(page);
  const ask = async (q: string) => {
    await page.getByLabel("Ask a follow-up").fill(q);
    const pending = page.waitForResponse(
      (r) => r.url().endsWith("/api/generate"),
      { timeout: 90000 },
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
  };
  await ask("What if my client pays two weeks late?");
  await expect(page.getByLabel("Scenario payment date")).toHaveValue(
    "2027-03-19",
  );
  await expect(page.locator(".verdict")).toContainText("−$520");
  await ask("Now show recurring charges and let me try skipping a renewal.");
  await button(page, "Skip Software renewal in this scenario").click();
  await expect(page.locator(".verdict")).toContainText("−$300");
  await expect(page.locator(".final")).toContainText("$3,000");
  await page.screenshot({ path: "test-results/personal-live.png" });
  expect(requests).toHaveLength(2);
  expect(requests[0]).toMatchObject({
    account: "personal",
    selection: { provider: "codex" },
  });
  expect(requests[1].previous).toContain("PaymentTiming");
  expect(JSON.stringify(requests)).not.toMatch(
    /Software renewal|3000|invoice,planned|Studio deposit|2027-03/,
  );
});
test("a personal payment shortfall gets a native-unit repair and an updated private draft", async ({
  page,
}) => {
  await sample(page);
  await switchTool(page, "timing");
  await button(page, "Two weeks late").click();
  await button(page, "Try €472.73 early").click();
  await expect(page.locator(".draft")).toContainText("€2,527.27");
  await expect(page.locator(".draft")).not.toContainText(
    /rent|reserve|balance|Studio|Software|\$/i,
  );
  await expect(page.locator(".final")).toContainText("$2,780");
  await button(page, "Try €472.72").click();
  await expect(page.locator(".verdict")).toContainText("−$0.01");
  await expect(page.locator(".draft")).toHaveCount(0);
  await button(page, "Try €472.73 early").click();
  await button(page, "Pin decision").click();
  await page.reload();
  await expect(page.locator(".draft")).toContainText("€472.73");
  await page
    .locator(".inspector")
    .getByText("Add transaction", { exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Description", { exact: true })
    .fill("Processing fee");
  await dialog.getByLabel("Date", { exact: true }).fill("2027-03-08");
  await dialog.getByLabel("Amount", { exact: true }).fill("22");
  await button(page, "Save transaction").click();
  await expect(page.locator(".notice")).toContainText("Processing fee");
  await expect(page.locator(".draft")).toHaveCount(0);
  await button(page, "Try €492.73 early").click();
  await expect(page.locator(".draft")).toContainText("€2,507.27");
  await expect(page.locator(".final")).toContainText("$2,758");
  await page.screenshot({ path: "test-results/personal-advance.png" });
  expect((await state(page)).Personal.ledger.transactions).toHaveLength(6);
});

test("live Codex combines the ledger and spending limit at phone width", async ({
  page,
}) => {
  test.skip(
    process.env.WHAT_IF_LIVE_FULL !== "1" ||
      process.env.WHAT_IF_LIVE_PERSONAL !== "1",
    "One extra Codex question using the sample CSV.",
  );
  test.setTimeout(125000);
  const requests: unknown[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/api/generate")) requests.push(r.postDataJSON());
  });
  const original = await sample(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const streams = await captureStreams(page);
  const question =
    "Show the transaction list together with my maximum safe spending limit.";
  await page.getByLabel("Ask a follow-up").fill(question);
  const pending = page.waitForResponse(
    (r) => r.url().endsWith("/api/generate"),
    { timeout: 100000 },
  );
  await button(page, "Ask").click();
  expect((await pending).status()).toBe(200);
  const { stream, previews, chunks, firstMs, doneMs } = await streams.evaluate(
    (list) => list[0],
  );
  expect(stream.trim()).toMatch(/data: \[DONE\]$/);
  const program = stream
    .split(/\r?\n/)
    .filter((line) => line.startsWith("data: {"))
    .map((line) => JSON.parse(line.slice(6)).choices[0].delta.content)
    .join("");
  console.log("Phone layout", { previews, chunks, firstMs, doneMs }, program);
  const code = validate(program);
  expect(code).toContain(blocks.ledger);
  expect(code).toContain(blocks.budget);
  const article = page.locator("article.finance");
  await expect(article).toHaveAttribute("data-layout-phase", "ready");
  await expect(article).toContainText("Studio deposit");
  await expect(article.locator(".tool")).toContainText("$2,500");
  await button(page, "Use limit").click();
  await expect(article.locator(".final")).toContainText("$280");
  await expect(
    article.getByText("Spending limit", { exact: true }),
  ).toBeVisible();
  await page.screenshot({ path: "test-results/live-phone.png" });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  const saved = await state(page);
  expect(saved.Personal.tools[0]).toMatchObject({
    generated: true,
    code,
    lastPrompt: question,
  });
  expect(saved.Personal.ledger).toEqual(original.Personal.ledger);
  expect(requests).toEqual([
    {
      question,
      selection: { provider: "codex", model: "gpt-6.3-astra" },
      account: "personal",
    },
  ]);
});
