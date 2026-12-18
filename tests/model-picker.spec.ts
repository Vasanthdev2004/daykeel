import { expect, test, type Page } from "@playwright/test";

const picker = (page: Page) =>
  page.getByRole("button", { name: "Choose provider and model" });
const search = (page: Page) =>
  page.getByRole("combobox", { name: "Search models" });

async function mockProviders(page: Page, failing = false) {
  const calls: object[] = [];
  await page.route("**/api/generate", async (route) => {
    calls.push({ action: "generate" });
    await route.abort();
  });
  await page.route("**/api/providers", async (route) => {
    const data = route.request().postDataJSON();
    calls.push(data);
    const { action, provider, model } = data;
    if (action === "status" && !(failing && provider === "opencode")) {
      await route.fulfill({
        json: {
          installed: true,
          connected: provider !== "opencode",
          models:
            provider === "codex"
              ? ["gpt-6.3-astra", "gpt-5.5"]
              : provider === "claude"
                ? ["sonnet", "opus"]
                : ["unavailable/model"],
        },
      });
    } else if (action === "select" && !failing) {
      await route.fulfill({
        json: {
          active: { provider, model },
          models: { [provider]: model, openai: "custom/saved-model" },
          keys: { openai: "saved" },
          local: true,
          terminal: false,
        },
      });
    } else {
      await route.fulfill({
        status: 502,
        json: { error: "Connection expired." },
      });
    }
  });
  await page.goto("/");
  return calls;
}

test("model picker searches connected models without sending or changing the draft", async ({
  page,
}) => {
  const calls = await mockProviders(page);
  const input = page.getByLabel("Ask a follow-up");
  await input.fill("Leave this prompt alone");
  expect(calls).toEqual([]);
  await picker(page).click();
  await expect(search(page)).toBeFocused();
  await expect(search(page)).toHaveValue("");
  await expect(
    page.getByRole("option", { name: /GPT-6\.3-Astra/ }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("option", { name: /unavailable/ })).toHaveCount(
    0,
  );
  await search(page).fill("unknown");
  await expect(page.getByText("No models found")).toBeVisible();
  await search(page).press("Enter");
  await search(page).press("Escape");
  await expect(picker(page)).toBeFocused();
  expect(calls).toHaveLength(3);
  expect(calls).toEqual(
    expect.arrayContaining(
      ["codex", "claude", "opencode"].map((provider) => ({
        action: "status",
        provider,
      })),
    ),
  );
  await picker(page).press("Enter");
  await expect(page.getByRole("option", { name: /Opus 5\.5/ })).toBeVisible();
  await search(page).fill("CLAUDE");
  await expect(page.getByRole("option")).toHaveCount(2);
  await search(page).press("ArrowDown");
  await search(page).press("Enter");
  await expect(picker(page)).toContainText("Opus 5.5");
  expect(calls.at(-1)).toEqual({
    action: "select",
    provider: "claude",
    model: "opus",
  });
  await picker(page).click();
  await page.getByRole("option", { name: /custom\/saved-model/ }).click();
  await expect(picker(page)).toContainText("custom/saved-model");
  expect(calls.at(-1)).toEqual({
    action: "select",
    provider: "openai",
    model: "custom/saved-model",
  });
  expect(calls).toHaveLength(11);
  await expect(input).toHaveValue("Leave this prompt alone");
});

test.describe("touch input", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("model picker stays usable after failed checks and selections on a phone", async ({
    page,
  }) => {
    const calls = await mockProviders(page, true);
    await picker(page).tap();
    await expect(search(page)).not.toBeFocused();
    await expect(page.getByText("Couldn’t check OpenCode.")).toBeVisible();
    const popup = page.getByRole("dialog", { name: "Choose model" });
    await expect(popup).toBeInViewport({ ratio: 1 });
    await page.getByRole("option", { name: /gpt-5.5/ }).tap();
    await expect(popup.getByRole("alert")).toHaveText("Connection expired.");
    await expect(picker(page)).toContainText("GPT-6.3-Astra");
    expect(calls.at(-1)).toEqual({
      action: "select",
      provider: "codex",
      model: "gpt-5.5",
    });
    await page.getByRole("button", { name: "Manage providers" }).tap();
    await expect(popup).toBeHidden();
    await expect(
      page.getByRole("combobox", { name: "Provider", exact: true }),
    ).toBeVisible();
  });
});

test("model picker groups every provider by name and keeps long lists short", async ({
  page,
}) => {
  const openRouter = Array.from({ length: 20 }, (_, i) => ({
    id: `openrouter/vendor/model-${i}`,
    name: `Model ${i}`,
    group: "OpenRouter",
  }));
  const opencode = [
    {
      id: "openrouter/anthropic/claude-opus-5.5",
      name: "Claude Opus 5.5",
      vendor: "anthropic",
      group: "OpenRouter",
    },
    ...openRouter,
    {
      id: "ollama-cloud/kimi-k3",
      vendor: "moonshot",
      group: "Ollama Cloud",
    },
    // The same model, with its maker named in one ID only.
    { id: "ollama-cloud/muse-ember-1.1", group: "Ollama Cloud" },
    {
      id: "openrouter/meta/muse-ember-1.1",
      vendor: "meta",
      group: "OpenRouter",
    },
  ];
  const catalogs: Record<string, object[]> = {
    codex: [
      {
        id: "gpt-6.3-astra",
        name: "GPT-6.3-Astra",
        description: "Our most capable and intuitive model.",
      },
      { id: "gpt-6.2-sol", name: "GPT-6.2-Sol" },
    ],
    claude: [
      { id: "claude-opus-5-5", name: "Opus 5.5", aliases: ["opus"] },
      { id: "claude-sonnet-5-5", name: "Sonnet 5.5", aliases: ["sonnet"] },
      { id: "claude-opus-4-8", name: "Opus 4.8", legacy: true },
    ],
    opencode,
  };
  const calls: { action: string; provider: string; model?: string }[] = [];
  const remote: string[] = [];
  page.on("request", (r) => {
    if (!r.url().startsWith("http://127.0.0.1:3089/")) remote.push(r.url());
  });
  await page.route("**/api/providers", async (route) => {
    const data = route.request().postDataJSON();
    calls.push(data);
    if (data.action === "status") {
      const catalog = catalogs[data.provider] as { id: string }[];
      await route.fulfill({
        json: {
          installed: true,
          connected: true,
          models: catalog.map((m) => m.id),
          catalog,
          connections:
            data.provider === "opencode"
              ? [
                  { value: "openrouter", label: "OpenRouter" },
                  { value: "ollama-cloud", label: "Ollama Cloud" },
                ]
              : undefined,
        },
      });
    } else
      await route.fulfill({
        json: {
          active: { provider: data.provider, model: data.model },
          // Gemini IDs saved from an older list keep their "models/" prefix.
          models: {
            [data.provider]: data.model,
            google: "models/gemini-4-hydrogen",
          },
          keys: { openrouter: "saved", google: "saved" },
          catalogs: {
            openrouter: [
              { id: "x-ai/grok-4.7", name: "Grok 4.7" },
              { id: "google/gemini-4-hydrogen", name: "Gemini 4 Hydrogen" },
            ],
            google: [
              { id: "gemini-4-hydrogen", name: "Gemini 4 Hydrogen" },
              { id: "gemini-4-carbon", name: "Gemini 4 Carbon" },
            ],
          },
          local: true,
          terminal: false,
        },
      });
  });
  await page.goto("/");
  await expect(picker(page)).toContainText("GPT-6.3-Astra");
  await picker(page).click();
  const group = (name: string) =>
    page.getByRole("group", { name, exact: true });
  await expect(group("Claude Code").getByRole("option")).toHaveCount(3);
  await expect(
    group("Claude Code").getByRole("option", { name: /^Opus 5\.5/ }),
  ).toContainText("claude-opus-5-5");
  // Codex names match their IDs, so no second label repeats them.
  await expect(
    group("ChatGPT · Codex").getByRole("option", { name: /GPT-6\.2-Sol/ }),
  ).not.toContainText("gpt-6.2-sol");
  // The provider is named once in the heading, not on every row.
  await expect(
    page.getByRole("option").getByText("ChatGPT · Codex", { exact: true }),
  ).toHaveCount(0);
  const routed = group("OpenRouter via OpenCode");
  await expect(routed.getByRole("option")).toHaveCount(6);
  const more = routed.getByRole("option", { name: /^Show 17 more/ });
  await expect(more).toHaveAttribute("aria-expanded", "false");
  await more.click();
  await expect(routed.getByRole("option")).toHaveCount(23);
  // The same row folds the list again.
  const less = routed.getByRole("option", { name: /^Show less/ });
  await expect(less).toHaveAttribute("aria-expanded", "true");
  await less.click();
  await expect(routed.getByRole("option")).toHaveCount(6);
  // An unnamed ID reads as a name.
  await expect(
    group("Ollama Cloud via OpenCode").getByRole("option", {
      name: /^Kimi K3 ?, Ollama Cloud$/,
    }),
  ).toBeVisible();
  await group("Claude Code")
    .getByRole("option", { name: "Show 1 more Claude Code models" })
    .click();
  await expect(
    group("Claude Code").getByRole("option", { name: /Opus 4\.8/ }),
  ).toBeVisible();
  // Search matches names, IDs and makers across every group.
  await search(page).fill("claude opus");
  await expect(page.getByRole("option")).toHaveCount(3);
  await search(page).fill("model-17");
  await expect(page.getByRole("option")).toHaveCount(1);
  await search(page).fill("moonshot");
  await expect(page.getByRole("option")).toHaveCount(1);
  await search(page).press("Enter");
  await expect(picker(page)).toContainText("Kimi K3");
  expect(calls.at(-1)).toEqual({
    action: "select",
    provider: "opencode",
    model: "ollama-cloud/kimi-k3",
  });
  // A cached API list appears on the next open without a provider request.
  await picker(page).click();
  await expect(
    group("OpenRouter").getByRole("option", { name: /Grok 4\.7/ }),
  ).toBeVisible();
  // A saved "models/" ID marks the listed row instead of adding a twin.
  const gemini = group("Google Gemini").getByRole("option");
  await expect(gemini).toHaveCount(2);
  await expect(gemini.first()).toHaveAccessibleName(/^Gemini 4 Hydrogen/);
  await expect(gemini.first()).toHaveAttribute("aria-selected", "false");
  // One model keeps one mark in every group.
  const mark = (option: ReturnType<typeof page.getByRole>) =>
    option.locator("svg").first().innerHTML();
  expect(await mark(gemini.first())).toBe(
    await mark(
      group("OpenRouter").getByRole("option", { name: /^Gemini 4 Hydrogen/ }),
    ),
  );
  await search(page).fill("muse ember");
  const muse = page.getByRole("option");
  await expect(muse).toHaveCount(2);
  expect(await mark(muse.first())).toBe(await mark(muse.last()));
  // Not the neutral mark for an unknown maker.
  await expect(muse.first().locator("svg.lucide-cpu")).toHaveCount(0);
  expect(calls.filter((c) => c.action !== "status")).toHaveLength(1);
  expect(remote).toEqual([]);
});

test.describe("narrow screens", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test("grouped rows fit a phone-width picker", async ({ page }) => {
    await mockProviders(page);
    await picker(page).click();
    const popup = page.getByRole("dialog", { name: "Choose model" });
    await expect(popup).toBeInViewport({ ratio: 1 });
    await expect(
      page.getByRole("group", { name: "Claude Code", exact: true }),
    ).toBeVisible();
    expect(
      await popup.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    ).toBe(true);
  });
});

test("model picker keeps a fixed provider order, folds older models and returns to the current model", async ({
  page,
}) => {
  const codex = [
    { id: "gpt-6.3-astra", name: "Astra From The CLI" },
    { id: "gpt-6.2-sol", name: "GPT-6.2-Sol" },
    { id: "gpt-5.5", name: "GPT-5.5", legacy: true },
    { id: "gpt-5.6-sol", name: "GPT-5.6-Sol", legacy: true },
  ];
  const routed = Array.from({ length: 12 }, (_, i) => ({
    id: `openrouter/vendor/model-${i}`,
    name: `Model ${i}`,
    group: "OpenRouter",
  }));
  const opencode = [
    {
      id: "ollama-cloud/glm-5.4",
      name: "GLM-5.4",
      vendor: "zai",
      group: "Ollama Cloud",
    },
    ...Array.from({ length: 7 }, (_, i) => ({
      id: `ollama-cloud/cloud-${i}`,
      group: "Ollama Cloud",
    })),
    ...routed,
    {
      id: "openrouter/google/gemma-4-26b-a4b-it:free",
      name: "Gemma 4 26B A4B Instruction Tuned Long Name (free)",
      group: "OpenRouter",
    },
  ];
  const catalogs: Record<string, { id: string }[]> = {
    codex,
    claude: [{ id: "claude-opus-5-5", name: "Opus 5.5", aliases: ["opus"] }],
    opencode,
  } as never;
  const delay: Record<string, number> = { codex: 1500 };
  let statuses = 0;
  await page.route("**/api/providers", async (route) => {
    const data = route.request().postDataJSON();
    if (data.action === "status") {
      statuses++;
      await new Promise((r) => setTimeout(r, delay[data.provider] ?? 0));
      const catalog = catalogs[data.provider];
      await route
        .fulfill({
          json: {
            installed: true,
            connected: true,
            models: catalog.map((m) => m.id),
            catalog,
            connections:
              data.provider === "opencode"
                ? [
                    { value: "ollama-cloud", label: "Ollama Cloud" },
                    { value: "openrouter", label: "OpenRouter" },
                  ]
                : undefined,
          },
        })
        .catch(() => {});
    } else
      await route.fulfill({
        json: {
          active: { provider: data.provider, model: data.model },
          models: { [data.provider]: data.model },
          keys: {},
          local: true,
          terminal: false,
        },
      });
  });
  await page.goto("/");
  await picker(page).click();
  const groups = () =>
    page
      .locator("[data-model-group]")
      .evaluateAll((all) => all.map((g) => g.getAttribute("data-model-group")));
  // A slow check keeps its place instead of landing below faster ones.
  await expect(
    page.getByRole("group", { name: "Claude Code", exact: true }),
  ).toBeVisible();
  expect((await groups())[0]).toBe("codex");
  await expect(page.getByText("Checking…")).toBeHidden({ timeout: 10000 });
  expect(await groups()).toEqual([
    "codex",
    "claude",
    "opencode:Ollama Cloud",
    "opencode:OpenRouter",
  ]);
  // Older Codex models fold away, so the next provider shows on open.
  const codexGroup = page.getByRole("group", {
    name: "ChatGPT · Codex",
    exact: true,
  });
  await expect(codexGroup.getByRole("option")).toHaveCount(3);
  await expect(
    codexGroup.getByRole("option", { name: /^Show 2 more/ }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("group", { name: "Claude Code", exact: true })
      .getByRole("option", { name: /^Opus 5\.5/ }),
  ).toBeInViewport();
  // Typing picks from the providers in their fixed order.
  await search(page).fill("GPT");
  await expect(page.getByRole("option").first()).toHaveAttribute(
    "data-highlighted",
  );
  await expect(page.getByRole("option").first()).toHaveAccessibleName(
    /^Astra From The CLI/,
  );
  await search(page).fill("");
  // The jump row scrolls a provider into view.
  const openRouter = page.getByRole("group", {
    name: "OpenRouter via OpenCode",
    exact: true,
  });
  await expect(openRouter.getByRole("option").first()).not.toBeInViewport();
  await page
    .getByRole("group", { name: "Jump to provider" })
    .getByRole("button", { name: "OpenRouter via OpenCode" })
    .click();
  await expect(openRouter.getByRole("option").first()).toBeInViewport();
  await expect(search(page)).toBeFocused();
  await page
    .getByRole("group", { name: "Ollama Cloud via OpenCode", exact: true })
    .getByRole("option", { name: /^GLM-5\.4/ })
    .click();
  await expect(picker(page)).toContainText("GLM-5.4");
  await expect(page.getByRole("dialog", { name: "Choose model" })).toBeHidden();
  // Reopening shows and highlights the current model.
  delay.codex = 0;
  await picker(page).click();
  const current = page.getByRole("option", { selected: true });
  await expect(current).toHaveAccessibleName(/^GLM-5\.4/);
  await expect(current).toBeInViewport();
  await expect(current).toHaveAttribute("data-highlighted");
  // A long name keeps its full width. Its ID waits for the tooltip.
  await search(page).fill("gemma");
  const gemma = page.getByRole("option", { name: /^Gemma 4 26B/ });
  await expect(gemma).toHaveAccessibleName(
    /^Gemma 4 26B A4B Instruction Tuned Long Name \(free\) ?, OpenRouter$/,
  );
  await expect(gemma).toHaveAttribute(
    "title",
    "openrouter/google/gemma-4-26b-a4b-it:free",
  );
  await page.keyboard.press("Escape");
  // Labels come from the last check, even before the next one runs.
  await page.reload();
  const before = statuses;
  await expect(picker(page)).toContainText("Astra From The CLI");
  expect(statuses).toBe(before);
});

test.describe("narrow names", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test("a long name wins over its ID on a phone", async ({ page }) => {
    await page.route("**/api/providers", (route) =>
      route.fulfill({
        json: {
          installed: true,
          connected: route.request().postDataJSON().provider === "opencode",
          models: [
            "openrouter/google/gemma-4-26b-a4b-it:free",
            "openrouter/google/gemma-4-26b-a4b-it:tee",
          ],
          catalog: [
            {
              id: "openrouter/google/gemma-4-26b-a4b-it:free",
              name: "Gemma 4 26B A4B (free)",
              group: "OpenRouter",
            },
            {
              id: "openrouter/google/gemma-4-26b-a4b-it:tee",
              name: "Gemma 4 26B A4B (TEE)",
              group: "OpenRouter",
            },
          ],
        },
      }),
    );
    await page.goto("/");
    await picker(page).click();
    const rows = page.getByRole("option");
    await expect(rows).toHaveCount(2);
    for (const row of await rows.all()) {
      const name = row.locator(".truncate").first();
      expect(
        await name.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      ).toBe(true);
    }
    await expect(rows.nth(1)).toHaveAccessibleName(
      /^Gemma 4 26B A4B \(TEE\) ?, OpenRouter$/,
    );
  });
});
