import { expect, test, type Locator, type Page } from "@playwright/test";

const picker = (page: Page) =>
  page.getByRole("button", { name: "Choose provider and model" });
const search = (page: Page) =>
  page.getByRole("combobox", { name: "Search models" });
const popup = (page: Page) =>
  page.getByRole("dialog", { name: "Choose model" });
const rail = (page: Page) => page.getByRole("toolbar", { name: "Providers" });
/** A provider tab. Its name gains ", checking" while its first check runs. */
const tab = (page: Page, name: string) =>
  rail(page).getByRole("button", {
    name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(,|$)`),
  });
const railNames = (page: Page) =>
  rail(page)
    .getByRole("button")
    .evaluateAll((all) => all.map((b) => b.getAttribute("aria-label")));
/** An OpenCode connection heading. Its name ends in its state. */
const heading = (page: Page, name: string) =>
  page.getByRole("option", { name: new RegExp(`^${name} \\d+ models? ?,`) });
const isOpen = (toggle: Locator, open: boolean) =>
  expect(toggle).toHaveAccessibleName(
    new RegExp(open ? ", expanded$" : ", collapsed$"),
  );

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
  await expect(popup(page)).toHaveAttribute("data-slot", "popover-popup");
  await expect(search(page)).toBeFocused();
  await expect(search(page)).toHaveValue("");
  await expect(
    page.getByRole("option", { name: /GPT-6\.3-Astra/ }),
  ).toHaveAttribute("aria-selected", "true");
  // A CLI that is not signed in keeps its tab and says so.
  await expect(tab(page, "OpenCode")).toHaveAccessibleName(
    "OpenCode, not signed in",
  );
  await tab(page, "OpenCode").click();
  await expect(
    popup(page).getByText(
      "OpenCode isn’t signed in. Sign in from Manage providers.",
    ),
  ).toBeVisible();
  await expect(page.getByRole("option", { name: /unavailable/ })).toHaveCount(
    0,
  );
  await search(page).fill("unknown");
  await expect(page.getByText("No models found")).toBeVisible();
  await search(page).press("Enter");
  // The first Escape clears the search, the second closes the picker.
  await search(page).press("Escape");
  await expect(search(page)).toHaveValue("");
  await expect(popup(page)).toBeVisible();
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
  await tab(page, "Claude Code").click();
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
  // The rail opens on the current provider.
  await expect(tab(page, "Claude Code")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await tab(page, "OpenAI").click();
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
  test("the phone sheet clears search, restores focus and keeps the draft after a model switch", async ({
    page,
  }, info) => {
    const calls = await mockProviders(page);
    const editor = page.getByLabel("Ask a follow-up");
    await editor.fill("Leave this draft here");
    await page.evaluate(() => {
      document.documentElement.style.setProperty(
        "--safe-area-inset-bottom",
        "32px",
      );
    });
    await picker(page).tap();
    const sheet = popup(page);
    await expect(sheet).toHaveAttribute("data-slot", "snap-drawer");
    await expect(
      sheet.getByRole("heading", { name: "Choose model" }),
    ).toBeVisible();
    await expect(sheet).toBeInViewport({ ratio: 1 });
    const bounds = (await sheet.boundingBox())!;
    expect(bounds.width).toBe(390);
    expect(bounds.y + bounds.height).toBeCloseTo(844, 0);
    const manage = (await sheet
      .getByRole("button", { name: "Manage providers" })
      .boundingBox())!;
    expect(manage.y + manage.height).toBeLessThanOrEqual(844 - 32);
    await expect(search(page)).not.toBeFocused();
    await expect(tab(page, "Claude Code")).toBeVisible();
    await page.screenshot({ path: info.outputPath("models-sheet.png") });
    await search(page).fill("Claude");
    await sheet.getByRole("button", { name: "Clear model search" }).tap();
    await expect(search(page)).toHaveValue("");
    await expect(search(page)).toBeFocused();
    await sheet.getByRole("button", { name: "Close", exact: true }).tap();
    await expect(sheet).toBeHidden();
    await expect(picker(page)).toBeFocused();
    await page.setViewportSize({ width: 320, height: 590 });
    await picker(page).tap();
    await search(page).fill("Claude");
    await expect(sheet).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: info.outputPath("search-sheet.png") });
    await sheet.getByRole("option", { name: /Opus 5\.5/ }).tap();
    await expect(sheet).toBeHidden();
    await expect(picker(page)).toBeFocused();
    await expect(picker(page)).toContainText("Opus 5.5");
    await expect(editor).toHaveValue("Leave this draft here");
    expect(calls.at(-1)).toEqual({
      action: "select",
      provider: "claude",
      model: "opus",
    });
  });

  test("model picker stays usable after failed checks and selections on a phone", async ({
    page,
  }) => {
    const calls = await mockProviders(page, true);
    await picker(page).tap();
    await expect(search(page)).not.toBeFocused();
    await expect(page.getByText("Couldn’t check OpenCode.")).toBeVisible();
    await expect(tab(page, "OpenCode")).toHaveAccessibleName(
      "OpenCode, couldn’t check",
    );
    await expect(popup(page)).toBeInViewport({ ratio: 1 });
    await page.getByRole("option", { name: /gpt-5.5/ }).tap();
    await expect(popup(page).getByRole("alert")).toHaveText(
      "Connection expired.",
    );
    // Behind a modal sheet the composer is inert. Both the checked row
    // and the underlying trigger must still name the original model.
    await expect(
      popup(page).getByRole("option", { selected: true }),
    ).toContainText("GPT-6.3-Astra");
    await expect(
      page.locator("[data-chat-provider-model-picker]"),
    ).toContainText("GPT-6.3-Astra");
    expect(calls.at(-1)).toEqual({
      action: "select",
      provider: "codex",
      model: "gpt-5.5",
    });
    await page.getByRole("button", { name: "Manage providers" }).tap();
    await expect(popup(page)).toBeHidden();
    await expect(
      page.getByRole("combobox", { name: "Provider", exact: true }),
    ).toBeVisible();
  });
});

const openRouterRows = Array.from({ length: 20 }, (_, i) => ({
  id: `openrouter/vendor/model-${i}`,
  name: `Model ${i}`,
  group: "OpenRouter",
}));
const railCatalogs: Record<string, object[]> = {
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
  opencode: [
    {
      id: "openrouter/anthropic/claude-opus-5.5",
      name: "Claude Opus 5.5",
      vendor: "anthropic",
      group: "OpenRouter",
    },
    ...openRouterRows,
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
  ],
};

async function mockRail(page: Page, catalogs = railCatalogs) {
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
              // Also listed by OpenCode's OpenRouter connection.
              { id: "anthropic/claude-opus-5.5", name: "Claude Opus 5.5" },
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
  return { calls, remote };
}

test("the rail opens on the current provider and each tab lists only its own models", async ({
  page,
}) => {
  const { calls, remote } = await mockRail(page);
  await expect(picker(page)).toContainText("GPT-6.3-Astra");
  await picker(page).click();
  await expect(page.getByText("Checking…")).toBeHidden();
  // The local CLIs keep one order.
  expect(await railNames(page)).toEqual([
    "ChatGPT · Codex",
    "Claude Code",
    "OpenCode",
  ]);
  await expect(tab(page, "ChatGPT · Codex")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const group = (name: string) =>
    page.getByRole("group", { name, exact: true });
  await expect(page.getByRole("option")).toHaveCount(2);
  await expect(group("ChatGPT · Codex").getByRole("option")).toHaveCount(2);
  // Codex names match their IDs, so no second label repeats them.
  await expect(
    page.getByRole("option", { name: /GPT-6\.2-Sol/ }),
  ).not.toContainText("gpt-6.2-sol");
  // The pane names the provider once, not on every row.
  await expect(
    page.getByRole("option").getByText("ChatGPT · Codex", { exact: true }),
  ).toHaveCount(0);
  await expect(page.getByRole("option", { name: /Opus/ })).toHaveCount(0);

  await tab(page, "Claude Code").click();
  await expect(tab(page, "Claude Code")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(tab(page, "ChatGPT · Codex")).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(search(page)).toBeFocused();
  const claude = group("Claude Code");
  await expect(page.getByRole("option", { name: /GPT/ })).toHaveCount(0);
  // Two current models and one row for the older one.
  await expect(claude.getByRole("option")).toHaveCount(3);
  await expect(
    claude.getByRole("option", { name: /^Opus 5\.5/ }),
  ).toContainText("claude-opus-5-5");
  const more = claude.getByRole("option", {
    name: "Show 1 more Claude Code models",
  });
  await more.click();
  await expect(claude.getByRole("option", { name: /Opus 4\.8/ })).toBeVisible();
  // The toggle keeps its place, and the older model opens below it.
  expect(
    await claude
      .getByRole("option")
      .evaluateAll((all) => all.map((o) => o.textContent)),
  ).toEqual([
    expect.stringMatching(/^Opus 5\.5/),
    expect.stringMatching(/^Sonnet 5\.5/),
    expect.stringMatching(/^Show less/),
    expect.stringMatching(/^Opus 4\.8/),
  ]);

  await tab(page, "OpenCode").click();
  const toggle = (name: string) => heading(page, name);
  // Only the first connection starts open. A closed one shows its count.
  await isOpen(toggle("OpenRouter"), true);
  await isOpen(toggle("Ollama Cloud"), false);
  await expect(toggle("Ollama Cloud")).toContainText("2 models");
  const routed = group("OpenRouter via OpenCode");
  await expect(routed.getByRole("option")).toHaveCount(23);
  const ollama = group("Ollama Cloud via OpenCode");
  await expect(ollama.getByRole("option")).toHaveCount(1);
  // The heading of a long connection stays at the top of the pane while
  // its models scroll under it.
  const pane = popup(page).locator('[data-slot="scroll-area-viewport"]');
  await pane.evaluate((el) => (el.scrollTop = 300));
  const paneTop = (await pane.boundingBox())!.y;
  await expect
    .poll(async () => (await toggle("OpenRouter").boundingBox())!.y)
    .toBeCloseTo(paneTop, 0);
  // Closing it from there keeps the heading at the top, past the list's
  // own padding.
  await toggle("OpenRouter").click();
  await isOpen(toggle("OpenRouter"), false);
  const closed = (await toggle("OpenRouter").boundingBox())!.y - paneTop;
  expect(closed).toBeGreaterThanOrEqual(0);
  expect(closed).toBeLessThanOrEqual(5);
  await expect(routed.getByRole("option")).toHaveCount(1);
  await expect(toggle("Ollama Cloud")).toBeInViewport();
  // A connection opens in place, under the pointer.
  const closedAt = (await toggle("Ollama Cloud").boundingBox())!.y;
  await toggle("Ollama Cloud").click();
  await isOpen(toggle("Ollama Cloud"), true);
  expect((await toggle("Ollama Cloud").boundingBox())!.y).toBeCloseTo(
    closedAt,
    0,
  );
  // An unnamed ID reads as a name.
  await expect(
    ollama.getByRole("option", { name: /^Kimi K3 ?, Ollama Cloud$/ }),
  ).toBeVisible();
  await toggle("OpenRouter").click();
  await isOpen(toggle("OpenRouter"), true);
  await expect(routed.getByRole("option")).toHaveCount(23);
  await toggle("Ollama Cloud").click();
  await expect(ollama.getByRole("option")).toHaveCount(1);

  // Search hides the rail and lists every provider's matches, each named.
  await search(page).fill("claude opus");
  await expect(rail(page)).toBeHidden();
  await expect(page.getByRole("option")).toHaveCount(3);
  const place = (name: RegExp) =>
    page
      .getByRole("option", { name })
      .locator('span[aria-hidden="true"]')
      .last();
  // Speech says what the row shows: the provider, and the connection.
  await expect(place(/^Opus 5\.5 ?, Claude Code$/)).toHaveText("Claude Code");
  await expect(
    place(/^Claude Opus 5\.5 ?, OpenRouter via OpenCode$/),
  ).toHaveText("OpenRouter via OpenCode");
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

  // Reopening starts on OpenCode, with the current model's connection open.
  await picker(page).click();
  await expect(tab(page, "OpenCode")).toHaveAttribute("aria-pressed", "true");
  await isOpen(toggle("Ollama Cloud"), true);
  await isOpen(toggle("OpenRouter"), false);
  const current = page.getByRole("option", { selected: true });
  await expect(current).toHaveAccessibleName(/^Kimi K3/);
  await expect(current).toBeInViewport();
  // API providers with a key follow the CLIs, in a fixed order.
  await expect(page.getByText("Checking…")).toBeHidden();
  expect(await railNames(page)).toEqual([
    "ChatGPT · Codex",
    "Claude Code",
    "OpenCode",
    "Google Gemini",
    "OpenRouter",
  ]);
  // Each short label stays on one line, the longest included.
  expect(
    await rail(page)
      .getByRole("button")
      .evaluateAll((all) =>
        all.map((b) => {
          const line = document.createRange();
          line.selectNodeContents(b.lastElementChild!);
          return line.getClientRects().length;
        }),
      ),
  ).toEqual([1, 1, 1, 1, 1]);
  // A cached API list appears without a provider request.
  await tab(page, "OpenRouter").click();
  await expect(
    group("OpenRouter").getByRole("option", { name: /Grok 4\.7/ }),
  ).toBeVisible();
  const mark = (option: Locator) => option.locator("svg").first().innerHTML();
  const routedGemini = await mark(
    group("OpenRouter").getByRole("option", { name: /^Gemini 4 Hydrogen/ }),
  );
  // A saved "models/" ID marks the listed row instead of adding a twin.
  await tab(page, "Google Gemini").click();
  const gemini = group("Google Gemini").getByRole("option");
  await expect(gemini).toHaveCount(2);
  await expect(gemini.first()).toHaveAccessibleName(/^Gemini 4 Hydrogen/);
  await expect(gemini.first()).toHaveAttribute("aria-selected", "false");
  // One model keeps one mark in every provider.
  expect(await mark(gemini.first())).toBe(routedGemini);
  await search(page).fill("muse ember");
  const muse = page.getByRole("option");
  await expect(muse).toHaveCount(2);
  expect(await mark(muse.first())).toBe(await mark(muse.last()));
  // Not the neutral mark for an unknown maker.
  await expect(muse.first().locator("svg.lucide-cpu")).toHaveCount(0);
  // OpenRouter's own row and OpenCode's OpenRouter row never sound alike.
  await search(page).fill("claude opus 5.5");
  const opus = page.getByRole("option", { name: /^Claude Opus 5\.5/ });
  await expect(opus).toHaveCount(2);
  await expect(opus.first()).toHaveAccessibleName(
    /^Claude Opus 5\.5 ?, OpenRouter via OpenCode$/,
  );
  await expect(opus.last()).toHaveAccessibleName(
    /^Claude Opus 5\.5 ?, OpenRouter$/,
  );
  expect(calls.filter((c) => c.action !== "status")).toHaveLength(1);
  expect(remote).toEqual([]);
});

test("keys move between the rail and the list, and Escape clears the search before closing", async ({
  page,
}) => {
  const { calls } = await mockRail(page);
  await picker(page).click();
  await expect(page.getByText("Checking…")).toBeHidden();
  // Left from the empty search reaches the current provider.
  await search(page).press("ArrowLeft");
  await expect(tab(page, "ChatGPT · Codex")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(tab(page, "Claude Code")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(tab(page, "Claude Code")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("option", { name: /^Opus 5\.5/ })).toBeVisible();
  // Right returns to the search, where the arrows move through the list.
  await page.keyboard.press("ArrowRight");
  await expect(search(page)).toBeFocused();
  await page.keyboard.press("ArrowDown");
  const option = (name: RegExp) => page.getByRole("option", { name });
  const highlighted = page.locator('[role="option"][data-highlighted]');
  await expect(option(/^Opus 5\.5/)).toHaveAttribute("data-highlighted");
  // Another provider never inherits the place highlighted before: its
  // current model is highlighted when listed, else nothing.
  await page.keyboard.press("ArrowDown");
  await expect(option(/^Sonnet 5\.5/)).toHaveAttribute("data-highlighted");
  await tab(page, "ChatGPT · Codex").click();
  await expect(search(page)).toBeFocused();
  await expect(highlighted).toHaveCount(1);
  await expect(highlighted).toHaveAccessibleName(/^GPT-6\.3-Astra/);
  await tab(page, "Claude Code").click();
  await expect(option(/^Opus 5\.5/)).toBeVisible();
  await expect(highlighted).toHaveCount(0);
  await page.keyboard.press("ArrowDown");
  await expect(option(/^Opus 5\.5/)).toHaveAttribute("data-highlighted");
  // Enter on "Show more" keeps the highlight on it, so a second Enter
  // closes it again instead of picking an older model.
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(option(/^Show 1 more/)).toHaveAttribute("data-highlighted");
  await page.keyboard.press("Enter");
  await expect(option(/^Show less/)).toHaveAttribute("data-highlighted");
  await expect(option(/^Opus 4\.8/)).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(option(/^Show 1 more/)).toHaveAttribute("data-highlighted");
  await expect(option(/^Opus 4\.8/)).toHaveCount(0);
  await expect(popup(page)).toBeVisible();
  expect(calls.filter((c) => c.action === "select")).toEqual([]);
  await search(page).fill("sol");
  await expect(rail(page)).toBeHidden();
  await expect(page.getByRole("option")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(search(page)).toHaveValue("");
  await expect(popup(page)).toBeVisible();
  await expect(rail(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(popup(page)).toBeHidden();
  await expect(picker(page)).toBeFocused();
  // Shift+Tab also reaches the rail, whose tooltip names the provider in
  // full. Escape closes the tooltip, then the picker.
  await picker(page).press("Enter");
  await search(page).press("Shift+Tab");
  await expect(tab(page, "ChatGPT · Codex")).toBeFocused();
  const tooltip = page.locator('[data-slot="tooltip-popup"]');
  await expect(tooltip).toHaveText("ChatGPT · Codex");
  await page.keyboard.press("Escape");
  await expect(tooltip).toBeHidden();
  await expect(popup(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(popup(page)).toBeHidden();
});

test.describe("phone layout", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("the picker fits a phone, never scrolls sideways and keeps the page still", async ({
    page,
  }) => {
    const many = Array.from({ length: 60 }, (_, i) => ({
      id: `openrouter/vendor/a-much-longer-model-identifier-${i}:free`,
      name: `Model ${i} With A Fairly Long Display Name (free)`,
      group: "OpenRouter",
    }));
    await page.route("**/api/providers", (route) => {
      const { provider } = route.request().postDataJSON();
      const catalog =
        provider === "opencode"
          ? many
          : (railCatalogs[provider] as { id: string }[]);
      return route.fulfill({
        json: {
          installed: true,
          connected: true,
          models: catalog.map((m) => m.id),
          catalog,
        },
      });
    });
    // A page before Daykeel, so a sideways swipe could go back to it.
    await page.goto("about:blank");
    await page.goto("/");
    const home = page.url();
    // A long conversation behind the picker, scrolled part way.
    const work = page.locator("[data-work-scroll]");
    await work.evaluate((el) => {
      const spacer = document.createElement("div");
      spacer.style.height = "3000px";
      el.append(spacer);
      el.scrollTop = 200;
    });
    // The document scrolls too, as it can when a phone zooms or raises its
    // keyboard. A gesture the picker does not use must not move it.
    await page.evaluate(() => {
      document.documentElement.style.overflow = "auto";
      document.body.style.overflow = "visible";
      const tall = document.createElement("div");
      tall.style.height = "2000px";
      document.body.append(tall);
      scrollTo(0, 120);
    });
    const still = () =>
      page.evaluate(() => [
        scrollX,
        scrollY,
        document.querySelector("[data-work-scroll]")!.scrollTop,
      ]);
    await picker(page).tap();
    await expect(page.getByText("Checking…")).toBeHidden();
    await tab(page, "OpenCode").tap();
    // A tap that Playwright retries while the popup still scales in scrolls
    // the page to reach its target. Put the page back, so every gesture
    // below starts part way down the page and the conversation.
    await page.evaluate(() => {
      scrollTo(0, 120);
      document.querySelector("[data-work-scroll]")!.scrollTop = 200;
    });
    const before = await still();
    expect(before).toEqual([0, 120, 200]);
    await expect(popup(page)).toBeInViewport({ ratio: 1 });
    const box = (await popup(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(844);
    // Nothing in the picker is wider than its box: no sideways scrolling.
    const overflowing = () =>
      popup(page).evaluate((root) =>
        [root, ...root.querySelectorAll("*")]
          .filter(
            (el): el is HTMLElement =>
              el instanceof HTMLElement &&
              // Screen reader text is clipped to a pixel on purpose.
              getComputedStyle(el).clipPath !== "inset(50%)" &&
              el.scrollWidth > el.clientWidth,
          )
          .map((el) => `${el.tagName} ${el.textContent?.slice(0, 40)}`),
      );
    expect(await overflowing()).toEqual([]);
    // Touch targets are at least 44px tall.
    for (const target of [
      ...(await rail(page).getByRole("button").all()),
      ...(await page.getByRole("option").all()).slice(0, 4),
      page.getByRole("button", { name: "Manage providers" }),
    ])
      expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44);

    const pane = popup(page).locator('[data-slot="scroll-area-viewport"]');
    const paneBox = (await pane.boundingBox())!;
    const x = paneBox.x + 60;
    const y = paneBox.y + paneBox.height - 40;
    // Wheel past the end of the list.
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, 20000);
    await expect
      .poll(() =>
        pane.evaluate(
          (el) => el.scrollTop + el.clientHeight >= el.scrollHeight - 1,
        ),
      )
      .toBe(true);
    await page.mouse.wheel(0, 2000);
    await page.waitForTimeout(300);
    expect(await still()).toEqual(before);
    // Swipe up past the end, then down past the top.
    const client = await page.context().newCDPSession(page);
    async function swipe(px: number, py: number, dy: number, dx = 0) {
      await client.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x: px, y: py }],
      });
      for (let i = 1; i <= 12; i++)
        await client.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [{ x: px + (dx * i) / 12, y: py + (dy * i) / 12 }],
        });
      await client.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
      await page.waitForTimeout(300);
    }
    await swipe(x, y, -300);
    expect(await still()).toEqual(before);
    const end = await pane.evaluate((el) => el.scrollTop);
    await swipe(x, paneBox.y + 40, 300);
    // The swipe scrolled the list itself.
    expect(await pane.evaluate((el) => el.scrollTop)).toBeLessThan(end);
    for (let i = 0; i < 30; i++) {
      if (!(await pane.evaluate((el) => el.scrollTop))) break;
      await swipe(x, paneBox.y + 40, 300);
    }
    await swipe(x, paneBox.y + 40, 300);
    expect(await pane.evaluate((el) => el.scrollTop)).toBe(0);
    expect(await still()).toEqual(before);
    // Gestures on the search field and the rail move nothing either.
    const field = (await search(page).boundingBox())!;
    await swipe(field.x + 40, field.y + 10, 300);
    await page.mouse.move(field.x + 40, field.y + 10);
    await page.mouse.wheel(0, -800);
    const tabs = (await rail(page).boundingBox())!;
    await swipe(tabs.x + 30, tabs.y + 20, 200);
    await page.waitForTimeout(300);
    expect(await still()).toEqual(before);
    // A sideways swipe across the list neither pans it nor reaches the
    // browser's back gesture.
    expect(await pane.evaluate((el) => getComputedStyle(el).touchAction)).toBe(
      "pan-y",
    );
    await swipe(paneBox.x + 8, paneBox.y + 120, 4, paneBox.width - 16);
    await swipe(
      paneBox.x + paneBox.width - 8,
      paneBox.y + 120,
      4,
      16 - paneBox.width,
    );
    await page.waitForTimeout(500);
    expect(page.url()).toBe(home);
    await expect(popup(page)).toBeVisible();
    expect(await still()).toEqual(before);
    expect(await pane.evaluate((el) => el.scrollLeft)).toBe(0);
    expect(await overflowing()).toEqual([]);
    await search(page).fill("long display");
    await expect(rail(page)).toBeHidden();
    expect(await overflowing()).toEqual([]);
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
  // A slow check keeps its tab in place and shows that it is checking.
  await expect(tab(page, "ChatGPT · Codex")).toHaveAccessibleName(
    "ChatGPT · Codex, checking",
  );
  await expect(tab(page, "ChatGPT · Codex")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(
    popup(page).getByText("Checking ChatGPT · Codex…"),
  ).toBeVisible();
  await expect(tab(page, "Claude Code")).toHaveAccessibleName("Claude Code");
  await expect
    .poll(() => railNames(page))
    .toEqual(["ChatGPT · Codex, checking", "Claude Code", "OpenCode"]);
  const height = (await popup(page).boundingBox())!.height;
  await expect(page.getByText("Checking…")).toBeHidden({ timeout: 10000 });
  expect(await railNames(page)).toEqual([
    "ChatGPT · Codex",
    "Claude Code",
    "OpenCode",
  ]);
  // Rows that arrive after the pane opened still highlight the current
  // model, so Enter and the arrows start from it.
  const current = page.getByRole("option", { selected: true });
  await expect(current).toHaveAccessibleName(/^Astra From The CLI/);
  await expect(current).toHaveAttribute("data-highlighted");
  // Older Codex models fold behind one row.
  await expect(page.getByRole("option")).toHaveCount(3);
  await expect(
    page.getByRole("option", { name: /^Show 2 more/ }),
  ).toBeVisible();
  // Switching providers never resizes the popup under the pointer.
  expect((await popup(page).boundingBox())!.height).toBeCloseTo(height, 0);
  await tab(page, "OpenCode").click();
  expect((await popup(page).boundingBox())!.height).toBeCloseTo(height, 0);
  await tab(page, "ChatGPT · Codex").click();
  // Typing picks from the providers in their fixed order.
  await search(page).fill("GPT");
  await expect(page.getByRole("option").first()).toHaveAttribute(
    "data-highlighted",
  );
  await expect(page.getByRole("option").first()).toHaveAccessibleName(
    /^Astra From The CLI/,
  );
  await search(page).fill("");
  await tab(page, "OpenCode").click();
  await page
    .getByRole("group", { name: "Ollama Cloud via OpenCode", exact: true })
    .getByRole("option", { name: /^GLM-5\.4/ })
    .click();
  await expect(picker(page)).toContainText("GLM-5.4");
  await expect(popup(page)).toBeHidden();
  // Reopening shows and highlights the current model.
  delay.codex = 0;
  await picker(page).click();
  await expect(tab(page, "OpenCode")).toHaveAttribute("aria-pressed", "true");
  await expect(current).toHaveAccessibleName(/^GLM-5\.4/);
  await expect(current).toBeInViewport();
  await expect(current).toHaveAttribute("data-highlighted");
  // A long name keeps its full width. Its ID waits for the tooltip.
  await search(page).fill("gemma");
  const gemma = page.getByRole("option", { name: /^Gemma 4 26B/ });
  await expect(gemma).toHaveAccessibleName(
    /^Gemma 4 26B A4B Instruction Tuned Long Name \(free\) ?, OpenRouter via OpenCode$/,
  );
  await expect(gemma).toHaveAttribute(
    "title",
    "openrouter/google/gemma-4-26b-a4b-it:free",
  );
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(popup(page)).toBeHidden();
  // Labels come from the last check, even before the next one runs.
  await page.reload();
  const before = statuses;
  await expect(picker(page)).toContainText("Astra From The CLI");
  expect(statuses).toBe(before);
});

test.describe("narrow names", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test("a keyboard opens the sheet with search focused and Escape clears it before closing", async ({
    page,
  }) => {
    await mockProviders(page);
    await picker(page).press("Enter");
    await expect(search(page)).toBeFocused();
    await search(page).fill("sonnet");
    await search(page).press("Escape");
    await expect(search(page)).toHaveValue("");
    await expect(popup(page)).toBeVisible();
    await search(page).press("Escape");
    await expect(popup(page)).toBeHidden();
    await expect(picker(page)).toBeFocused();
  });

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
    await tab(page, "OpenCode").click();
    const rows = page.getByRole("option", { name: /^Gemma/ });
    await expect(rows).toHaveCount(2);
    for (const row of await rows.all()) {
      const name = row.locator("[data-model-name]");
      expect(
        await name.evaluate(
          (el) =>
            el.scrollWidth <= el.clientWidth + 1 &&
            el.scrollHeight <= el.clientHeight + 1,
        ),
      ).toBe(true);
    }
    await expect(rows.nth(1)).toHaveAccessibleName(
      /^Gemma 4 26B A4B \(TEE\) ?, OpenRouter$/,
    );
  });
});

test("reopening shows and highlights a current model deep in a long connection", async ({
  page,
}) => {
  await mockRail(page);
  await picker(page).click();
  await search(page).fill("model-19");
  await expect(page.getByRole("option")).toHaveCount(1);
  await search(page).press("Enter");
  await expect(picker(page)).toContainText("Model 19");
  await picker(page).click();
  await expect(page.getByText("Checking…")).toBeHidden();
  const current = page.getByRole("option", { selected: true });
  await expect(current).toHaveAccessibleName(/^Model 19/);
  await expect(current).toBeInViewport({ ratio: 1 });
  await expect(current).toHaveAttribute("data-highlighted");
  // It sits far below the first rows, which scrolled away.
  await expect(
    page.getByRole("option", { name: /^Model 0 ?,/ }),
  ).not.toBeInViewport();
  // It opens near the middle of the pane, with its neighbours in view.
  const pane = (await popup(page)
    .locator('[data-slot="scroll-area-viewport"]')
    .boundingBox())!;
  const row = (await current.boundingBox())!;
  expect(
    Math.abs(row.y + row.height / 2 - (pane.y + pane.height / 2)),
  ).toBeLessThan(pane.height / 4);
});

test("a saved alias marks its listed model, and a refused switch says so", async ({
  page,
}) => {
  // The CLI first reports only the alias, then its full catalog.
  let catalog = false;
  const calls: { action: string; model?: string }[] = [];
  await page.route("**/api/providers", async (route) => {
    const data = route.request().postDataJSON();
    calls.push(data);
    if (data.action === "status") {
      const list =
        data.provider === "claude"
          ? catalog
            ? (railCatalogs.claude as { id: string }[])
            : [{ id: "opus" }]
          : (railCatalogs[data.provider] as { id: string }[]);
      await route.fulfill({
        json: {
          installed: true,
          connected: data.provider !== "opencode",
          models: list.map((m) => m.id),
          catalog: catalog || data.provider !== "claude" ? list : undefined,
        },
      });
      return;
    }
    // The server keeps Opus when asked for Sonnet.
    const model = data.model === "claude-sonnet-5-5" ? "opus" : data.model;
    await route.fulfill({
      json: {
        active: { provider: data.provider, model },
        models: { [data.provider]: model },
        keys: {},
        local: true,
        terminal: false,
      },
    });
  });
  await page.goto("/");
  await picker(page).click();
  await tab(page, "Claude Code").click();
  await page.getByRole("option", { name: /^Opus/ }).click();
  await expect(picker(page)).toContainText("Opus 5.5");
  expect(calls.at(-1)).toEqual({
    action: "select",
    provider: "claude",
    model: "opus",
  });
  catalog = true;
  await picker(page).click();
  await expect(page.getByText("Checking…")).toBeHidden();
  await expect(tab(page, "Claude Code")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  // The alias selects the catalog's row instead of adding one of its own.
  const opus = page.getByRole("option", { name: /Opus/ });
  await expect(opus).toHaveCount(1);
  await expect(opus).toHaveAccessibleName(/^Opus 5\.5/);
  await expect(opus).toHaveAttribute("aria-selected", "true");
  await page.getByRole("option", { name: /^Sonnet 5\.5/ }).click();
  await expect(popup(page).getByRole("alert")).toHaveText(
    "The selected model was unavailable.",
  );
  await expect(popup(page)).toBeVisible();
  await expect(picker(page)).toContainText("Opus 5.5");
  expect(calls.at(-1)).toEqual({
    action: "select",
    provider: "claude",
    model: "claude-sonnet-5-5",
  });
});

for (const width of [1440, 390]) {
  test.describe(`connection at the bottom · ${width}px`, () => {
    const phone = width === 390;
    test.use({ viewport: { width, height: 844 }, hasTouch: phone });
    test("expanding OpenRouter reveals its first models without a second scroll", async ({
      page,
    }, info) => {
      const { calls } = await mockRail(page, {
        ...railCatalogs,
        opencode: [
          ...Array.from({ length: 20 }, (_, i) => ({
            id: `ollama-cloud/cloud-${i}`,
            group: "Ollama Cloud",
          })),
          // This first name wraps on narrow screens.
          {
            ...openRouterRows[0],
            name: "Model 0 With A Long Display Name (free)",
          },
          ...openRouterRows.slice(1),
        ],
      });
      const press = (row: Locator) => (phone ? row.tap() : row.click());
      await press(picker(page));
      await expect(page.getByText("Checking…")).toBeHidden();
      await press(tab(page, "OpenCode"));
      const toggle = heading(page, "OpenRouter");
      await isOpen(toggle, false);
      const pane = popup(page).locator('[data-slot="scroll-area-viewport"]');
      await pane.evaluate((el) => el.scrollTo(0, el.scrollHeight));
      await expect(toggle).toBeInViewport({ ratio: 1 });
      await press(toggle);
      await isOpen(toggle, true);
      await expect(toggle).toBeInViewport({ ratio: 1 });
      const rows = page.getByRole("option", { name: /^Model \d/ });
      await expect(rows.first()).toBeInViewport({ ratio: 1 });
      await expect(rows.nth(2)).toBeInViewport({ ratio: 1 });
      await popup(page).screenshot({ path: info.outputPath("expanded.png") });
      expect(calls.filter((c) => c.action === "select")).toEqual([]);
      await press(rows.first());
      await expect(popup(page)).toBeHidden();
      expect(calls.at(-1)).toEqual({
        action: "select",
        provider: "opencode",
        model: openRouterRows[0].id,
      });
    });
  });
}

test("Enter on Show more reveals older models and keeps the highlight on the toggle", async ({
  page,
}) => {
  await mockRail(page, {
    ...railCatalogs,
    claude: [
      ...Array.from({ length: 15 }, (_, i) => ({ id: `claude-model-${i}` })),
      { id: "claude-opus-4-8", name: "Opus 4.8", legacy: true },
    ],
  });
  await picker(page).click();
  await expect(page.getByText("Checking…")).toBeHidden();
  await tab(page, "Claude Code").click();
  await search(page).press("End");
  const more = page.getByRole("option", { name: /^Show 1 more/ });
  await expect(more).toHaveAttribute("data-highlighted");
  await expect(more).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("option", { name: /^Show less/ }),
  ).toHaveAttribute("data-highlighted");
  await expect(page.getByRole("option", { name: /^Opus 4\.8/ })).toBeInViewport(
    { ratio: 1 },
  );
});

// The last model now sits under the original press. A second click or tap
// there must still leave the connection open without switching models.
const lastOllamaModel = (page: Page) =>
  page
    .getByRole("group", { name: "Ollama Cloud via OpenCode" })
    .getByRole("option")
    .last();

test("a double click on a connection opens it and never picks a model", async ({
  page,
}) => {
  const { calls } = await mockRail(page);
  await picker(page).click();
  await expect(page.getByText("Checking…")).toBeHidden();
  await tab(page, "OpenCode").click();
  const ollama = heading(page, "Ollama Cloud");
  await ollama.scrollIntoViewIfNeeded();
  const at = (await ollama.boundingBox())!.y;
  await ollama.dblclick();
  await isOpen(ollama, true);
  expect((await lastOllamaModel(page).boundingBox())!.y).toBeCloseTo(at, 0);
  await expect(popup(page)).toBeVisible();
  expect(calls.filter((c) => c.action === "select")).toEqual([]);
});

test.describe("double tap", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("a double tap on a connection opens it and never picks a model", async ({
    page,
  }) => {
    const { calls } = await mockRail(page);
    await picker(page).tap();
    await expect(page.getByText("Checking…")).toBeHidden();
    await tab(page, "OpenCode").tap();
    const ollama = heading(page, "Ollama Cloud");
    await ollama.scrollIntoViewIfNeeded();
    const box = (await ollama.boundingBox())!;
    const client = await page.context().newCDPSession(page);
    const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    for (let i = 0; i < 2; i++) {
      await client.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [point],
      });
      await client.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
      await page.waitForTimeout(120);
    }
    await page.waitForTimeout(300);
    await isOpen(ollama, true);
    expect((await lastOllamaModel(page).boundingBox())!.y).toBeCloseTo(
      box.y,
      0,
    );
    await expect(popup(page)).toBeVisible();
    expect(calls.filter((c) => c.action === "select")).toEqual([]);
  });
});

test.describe("short screen", () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true });
  test("a first open keeps its size and place while the lists arrive", async ({
    page,
  }) => {
    await page.route("**/api/providers", async (route) => {
      const { provider } = route.request().postDataJSON();
      await new Promise((r) =>
        setTimeout(r, provider === "opencode" ? 1600 : 1000),
      );
      const catalog = railCatalogs[provider] as { id: string }[];
      await route
        .fulfill({
          json: {
            installed: true,
            connected: true,
            models: catalog.map((m) => m.id),
            catalog,
          },
        })
        .catch(() => {});
    });
    await page.goto("/");
    await picker(page).tap();
    await expect(
      popup(page).getByText("Checking ChatGPT · Codex…"),
    ).toBeVisible();
    // Past the scale-in, before any list arrives.
    await page.waitForTimeout(400);
    const first = (await popup(page).boundingBox())!;
    await expect(page.getByText("Checking…")).toBeHidden({ timeout: 10000 });
    await expect(popup(page)).toBeInViewport({ ratio: 1 });
    await expect(search(page)).toBeInViewport({ ratio: 1 });
    const last = (await popup(page).boundingBox())!;
    expect(last.y).toBeCloseTo(first.y, 0);
    expect(last.height).toBeCloseTo(first.height, 0);
  });
});

test("a long connection renders a page at a time and grows as it scrolls or the keys move", async ({
  page,
}) => {
  const long = Array.from({ length: 150 }, (_, i) => ({
    id: `openrouter/vendor/model-${i}`,
    name: `Model ${i}`,
    group: "OpenRouter",
  }));
  const calls: { action: string; model?: string }[] = [];
  await page.route("**/api/providers", async (route) => {
    const data = route.request().postDataJSON();
    calls.push(data);
    if (data.action !== "status") {
      await route.fulfill({
        json: {
          active: { provider: data.provider, model: data.model },
          models: { [data.provider]: data.model },
          keys: {},
          local: true,
          terminal: false,
        },
      });
      return;
    }
    const catalog =
      data.provider === "opencode"
        ? [
            ...long,
            {
              id: "ollama-cloud/kimi-k3",
              vendor: "moonshot",
              group: "Ollama Cloud",
            },
          ]
        : (railCatalogs[data.provider] as { id: string }[]);
    await route.fulfill({
      json: {
        installed: true,
        connected: true,
        models: catalog.map((m) => m.id),
        catalog,
      },
    });
  });
  await page.goto("/");
  await picker(page).click();
  await expect(page.getByText("Checking…")).toBeHidden();
  await tab(page, "OpenCode").click();
  const openRouter = heading(page, "OpenRouter");
  await isOpen(openRouter, true);
  // The heading counts every model, while the pane renders one page.
  await expect(openRouter).toContainText("150 models");
  const options = page.getByRole("option");
  const model = (i: number) =>
    page.getByRole("option", { name: new RegExp(`^Model ${i} ?,`) });
  await expect(model(0)).toBeVisible();
  expect(await options.count()).toBeLessThan(100);
  await expect(model(149)).toHaveCount(0);
  // The arrow keys keep going past the first page.
  await expect(search(page)).toBeFocused();
  for (let i = 0; i < 100; i++) await page.keyboard.press("ArrowDown");
  const highlighted = page.locator('[role="option"][data-highlighted]');
  await expect(highlighted).toHaveAccessibleName(/^Model 98 ?,/);
  await expect(highlighted).toBeInViewport();
  // Scrolling to the end brings in the rest, then the next connection.
  const pane = popup(page).locator('[data-slot="scroll-area-viewport"]');
  await expect
    .poll(async () => {
      await pane.evaluate((el) => el.scrollTo(0, el.scrollHeight));
      return model(149).count();
    })
    .toBe(1);
  await expect(heading(page, "Ollama Cloud")).toBeAttached();
  // The open provider's tab goes back to the top of its list.
  await tab(page, "OpenCode").click();
  await expect.poll(() => pane.evaluate((el) => el.scrollTop)).toBe(0);
  await expect(openRouter).toBeInViewport();
  // A search with many matches renders a page too, and grows the same way.
  await search(page).fill("model");
  await expect(model(0)).toBeVisible();
  expect(await options.count()).toBeLessThan(100);
  await expect
    .poll(async () => {
      await pane.evaluate((el) => el.scrollTo(0, el.scrollHeight));
      return model(149).count();
    })
    .toBe(1);
  await search(page).fill("model 120");
  await expect(options).toHaveCount(1);
  await search(page).press("Enter");
  await expect(picker(page)).toContainText("Model 120");
  expect(calls.at(-1)).toEqual({
    action: "select",
    provider: "opencode",
    model: "openrouter/vendor/model-120",
  });
  // A current model past the first page still shows, highlighted.
  await picker(page).click();
  await expect(page.getByText("Checking…")).toBeHidden();
  const current = page.getByRole("option", { selected: true });
  await expect(current).toHaveAccessibleName(/^Model 120 ?,/);
  await expect(current).toBeInViewport({ ratio: 1 });
  await expect(current).toHaveAttribute("data-highlighted");
});

test("a second click held up by a busy page still never undoes the first", async ({
  page,
}) => {
  const { calls } = await mockRail(page);
  await picker(page).click();
  await expect(page.getByText("Checking…")).toBeHidden();
  await tab(page, "OpenCode").click();
  const ollama = heading(page, "Ollama Cloud");
  await ollama.scrollIntoViewIfNeeded();
  await isOpen(ollama, false);
  await ollama.evaluate((el) => {
    const box = el.getBoundingClientRect();
    const init = {
      bubbles: true,
      cancelable: true,
      detail: 1,
      clientX: box.x + 20,
      clientY: box.y + box.height / 2,
    };
    el.dispatchEvent(new MouseEvent("click", init));
    // The second click of a double click, queued while the page is busy:
    // its time is when it happened, not when the page gets to it.
    const second = new MouseEvent("click", init);
    const busy = performance.now() + 600;
    while (performance.now() < busy);
    el.dispatchEvent(second);
  });
  await isOpen(ollama, true);
  await expect(popup(page)).toBeVisible();
  // A later click is deliberate, and closes it.
  await page.waitForTimeout(450);
  await ollama.click();
  await isOpen(ollama, false);
  expect(calls.filter((c) => c.action === "select")).toEqual([]);
});
