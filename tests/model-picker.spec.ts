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
    page.getByRole("option", { name: /gpt-6.3-astra/ }),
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
  await expect(page.getByRole("option", { name: /opus/ })).toBeVisible();
  await search(page).fill("CLAUDE");
  await expect(page.getByRole("option")).toHaveCount(2);
  await search(page).press("ArrowDown");
  await search(page).press("Enter");
  await expect(picker(page)).toContainText("opus");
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
    await expect(picker(page)).toContainText("gpt-6.3-astra");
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
