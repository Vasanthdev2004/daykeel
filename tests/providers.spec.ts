import { test, expect, type Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
async function choose(page: Page, field: string, value: string) {
  await page.getByRole("combobox", { name: field, exact: true }).click();
  await page.getByRole("option", { name: value, exact: true }).click();
}

test("API provider overrides persist, and removing an active key restores Codex", async ({
  page,
}) => {
  const secret = "test-credential-only-xyz";
  await page.goto("/");
  await button(page, "Settings").click();
  await button(page, "Providers").click();
  await expect(
    page.getByRole("combobox", { name: "Provider", exact: true }),
  ).toHaveText(/ChatGPT · Codex/);
  await expect(button(page, "Use offline")).toHaveCount(0);
  await choose(page, "Provider", "OpenAI");
  await page.screenshot({ path: "test-results/providers.png" });
  const input = page.locator('input[aria-label="API key"]');
  await expect(input).toHaveAttribute("type", "password");
  await input.fill(secret);
  await choose(page, "Model", "Custom model ID…");
  await page.getByLabel("Custom model ID").fill("example/model-v1");
  // Saving a key loads its model list once. The list is mocked here, so the
  // test key never reaches a provider.
  let selected: Promise<object> | undefined;
  page.on("response", (r) => {
    if (
      r.url().endsWith("/api/providers") &&
      r.request().postDataJSON()?.action === "select"
    )
      selected = r.json();
  });
  const catalog = [
    { id: "example/model-v2", name: "Example Model V2" },
    { id: "example/model-v3" },
  ];
  await page.route("**/api/providers", async (route) => {
    const data = route.request().postDataJSON();
    if (data.action !== "models") return route.continue();
    expect(data).toEqual({ provider: "openai", action: "models" });
    await route.fulfill({
      json: {
        models: catalog.map((m) => m.id),
        catalog,
        state: { ...(await selected), catalogs: { openai: catalog } },
      },
    });
  });
  const response = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/providers") &&
      r.request().postDataJSON().action === "select",
  );
  await button(page, "Save key and use model").click();
  const saved = await response;
  expect(saved.status()).toBe(200);
  expect(await saved.text()).not.toContain(secret);
  await expect(input).toHaveValue("");
  await expect(
    page.getByText("Using OpenAI for new questions. Loaded 2 models."),
  ).toBeVisible();
  await expect(
    page.getByText("example/model-v1", { exact: true }).first(),
  ).toBeVisible();
  // The cached list reaches the composer picker without another request.
  await page.keyboard.press("Escape");
  const opened: string[] = [];
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (url.origin !== "http://127.0.0.1:3089") opened.push(r.url());
    else if (url.pathname === "/api/providers")
      opened.push("providers " + r.postDataJSON()?.action);
  });
  await page
    .getByRole("button", { name: /^Choose provider and model · .+/ })
    .click();
  const openai = page.getByRole("group", { name: "OpenAI", exact: true });
  await expect(
    openai.getByRole("option", { name: /Example Model V2/ }),
  ).toBeVisible();
  await expect(
    openai.getByRole("option", { name: /example\/model-v1/ }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(openai.getByRole("option")).toHaveCount(3);
  await page.keyboard.press("Escape");
  expect(opened).toEqual([
    "providers status",
    "providers status",
    "providers status",
  ]);
  await page.reload();
  await expect(
    page.getByRole("button", { name: /^Choose provider and model · .+/ }),
  ).toContainText("example/model-v1");
  expect(await page.content()).not.toContain(secret);
  expect(
    await page.evaluate(() =>
      JSON.stringify([localStorage, sessionStorage, document.cookie]),
    ),
  ).not.toContain(secret);
  await page.route("**/api/generate", async (route) => {
    const data = route.request().postDataJSON();
    expect(data.selection).toEqual({
      provider: "openai",
      model: "example/model-v1",
    });
    expect(JSON.stringify(data)).not.toContain(secret);
    await route.fulfill({ status: 401 });
  });
  await button(page, "Compare options").click();
  await expect(page.getByText(/Check your API key/)).toBeVisible();
  await page
    .getByRole("button", { name: /^Choose provider and model · .+/ })
    .click();
  await button(page, "Manage providers").click();
  await button(page, "Remove key").click();
  await button(page, "Confirm removal").click();
  await expect(page.getByText("Saved key removed.")).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("button", { name: /^Choose provider and model · .+/ }),
  ).toContainText("GPT-6.3-Astra");
  await page
    .getByRole("button", { name: /^Choose provider and model · .+/ })
    .click();
  await button(page, "Manage providers").click();
  await choose(page, "Provider", "OpenAI");
  await expect(button(page, "Remove key")).toHaveCount(0);
});

test("phone provider switch, OAuth and terminal UI use only the selected CLI", async ({
  page,
}) => {
  const requests: string[] = [];
  await page.route("**/api/providers", async (route) => {
    const { provider, action } = route.request().postDataJSON();
    requests.push(action + " " + provider);
    if (action === "login" && provider === "codex") {
      await route.fulfill({
        contentType: "application/x-ndjson",
        body: JSON.stringify({ success: true }) + "\n",
      });
    } else if (action === "login")
      await route.fulfill({ json: { launched: true } });
    else
      await route.fulfill({
        json: {
          installed: true,
          connected: true,
          models:
            provider === "opencode"
              ? ["provider/model", "second/alternate"]
              : ["test-model"],
          connections:
            provider === "opencode"
              ? [
                  { label: "First", value: "provider" },
                  { label: "Second", value: "second" },
                ]
              : undefined,
        },
      });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page
    .getByRole("button", { name: /^Choose provider and model · .+/ })
    .click();
  await button(page, "Manage providers").click();
  await expect(
    page.getByRole("combobox", { name: "Provider", exact: true }),
  ).toContainText("ChatGPT · Codex");
  await expect(page.getByText("Signed in", { exact: true })).toBeVisible();
  const checked = requests.filter((r) => r === "status codex").length;
  await button(page, "Sign in with ChatGPT").click();
  await expect
    .poll(() => requests.filter((r) => r === "status codex").length)
    .toBe(checked + 1);
  await choose(page, "Provider", "Claude Code");
  await expect(page.getByText("Signed in", { exact: true })).toBeVisible();
  const panel = page.getByRole("dialog", { name: "Settings" });
  const active = panel
    .locator('[data-slot="settings-row"]')
    .filter({ has: page.getByText("Active model", { exact: true }) });
  await expect(active).toContainText("ChatGPT · Codex");
  await expect(active).toContainText("gpt-6.3-astra");
  await expect(button(page, "Use model")).toHaveCSS("font-size", "13px");
  await page.screenshot({ path: "test-results/providers-mobile.png" });
  expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  if (process.platform === "win32") {
    await button(page, "Sign in via terminal").click();
    await expect(page.getByText(/Finish in the terminal/)).toBeVisible();
    expect(requests).toContain("login claude");
  }
  await choose(page, "Provider", "OpenCode");
  await expect(
    page.getByRole("combobox", { name: "Model", exact: true }),
  ).toContainText("provider/model");
  await choose(page, "Connected provider", "Second");
  await expect(
    page.getByRole("combobox", { name: "Model", exact: true }),
  ).toContainText("second/alternate");
  await choose(page, "Provider", "OpenRouter");
  await expect(page.locator('input[aria-label="API key"]')).toHaveValue("");
  expect(requests).not.toContain("select opencode");
});
