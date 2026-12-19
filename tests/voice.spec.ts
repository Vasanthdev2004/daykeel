import { expect, test, type Page, type Request } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";

test.use({
  launchOptions: {
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
    ],
  },
  permissions: ["microphone"],
});

const heard = "What if my client pays 2 weeks late?";
const note =
  "Audio goes to ChatGPT · Codex for transcription under its data policy. Daykeel doesn’t keep a copy.";
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const editor = (page: Page) => page.getByLabel("Ask a follow-up");
const notice = (page: Page) => page.locator("[data-voice-notice]");

// Collects every stream the page opens so tests can prove the mic was released.
async function trackMicrophone(page: Page) {
  await page.addInitScript(() => {
    const streams: MediaStream[] = [];
    Object.assign(window, { voiceStreams: streams });
    const open = navigator.mediaDevices.getUserMedia.bind(
      navigator.mediaDevices,
    );
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const stream = await open(constraints);
      streams.push(stream);
      return stream;
    };
  });
}
const liveTracks = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as { voiceStreams: MediaStream[] }).voiceStreams
        .flatMap((stream) => stream.getTracks())
        .filter((track) => track.readyState === "live").length,
  );

async function mockTranscribe(
  page: Page,
  reply: { status?: number; json: object },
) {
  const requests: Request[] = [];
  await page.route("**/api/transcribe", async (route) => {
    requests.push(route.request());
    await route.fulfill(reply);
  });
  return requests;
}

// Two seconds of the fake device's tone is well over the 1 KiB minimum clip.
async function record(page: Page) {
  await button(page, "Start voice input").click();
  await expect(button(page, "Stop and transcribe")).toBeVisible();
  await expect(page.locator("[data-voice-elapsed]")).toHaveText("0:02");
}

test("a recording is transcribed by the selected provider and left for review", async ({
  page,
}, info) => {
  const generated: string[] = [];
  await page.route("**/api/generate", (route) => {
    generated.push(route.request().url());
    return route.abort();
  });
  const requests = await mockTranscribe(page, { json: { text: heard } });
  await trackMicrophone(page);
  await page.goto("/");
  await editor(page).fill("Quick check:");
  await record(page);
  await expect(notice(page)).toContainText(note);
  await expect(button(page, "Ask")).toBeDisabled();
  await page.screenshot({ path: info.outputPath("recording.png") });
  const { violations } = await new AxeBuilder({ page })
    .include('[data-slot="composer-shell"]')
    .analyze();
  expect(
    violations
      .filter((v) => ["critical", "serious"].includes(v.impact ?? ""))
      .map((v) => [v.id, v.nodes.map((n) => n.target)]),
  ).toEqual([]);
  await button(page, "Stop and transcribe").click();
  await expect(editor(page)).toHaveValue("Quick check: " + heard);
  await expect(editor(page)).toBeFocused();
  await expect(button(page, "Start voice input")).toBeVisible();
  await expect(button(page, "Ask")).toBeEnabled();
  expect(await liveTracks(page)).toBe(0);

  expect(requests).toHaveLength(1);
  const headers = requests[0].headers();
  expect(headers["x-what-if"]).toBe("1");
  expect(headers["x-voice-provider"]).toBe("codex");
  expect(headers["x-voice-model"]).toBe("gpt-6.3-astra");
  expect(headers["content-type"]).toMatch(/^audio\/(webm|ogg|mp4)\b/);
  const audio = requests[0].postDataBuffer()!;
  expect(audio.length).toBeGreaterThan(1024);
  if (headers["content-type"].startsWith("audio/webm"))
    expect(audio.subarray(0, 4).toString("hex")).toBe("1a45dfa3");
  // Inserting for review must never send on its own.
  expect(generated).toEqual([]);

  // The privacy note is a first-use explanation, and Enter also stops.
  await editor(page).fill("");
  await record(page);
  await expect(notice(page)).not.toContainText(note);
  await editor(page).press("Enter");
  await expect(editor(page)).toHaveValue(heard);
  expect(requests).toHaveLength(2);
  expect(generated).toEqual([]);
});

test("Escape discards the recording without sending audio", async ({
  page,
}) => {
  const requests = await mockTranscribe(page, { json: { text: heard } });
  await trackMicrophone(page);
  await page.goto("/");
  await editor(page).fill("Keep this draft");
  await record(page);
  await page.keyboard.press("Escape");
  await expect(button(page, "Start voice input")).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
  await expect(editor(page)).toHaveValue("Keep this draft");
  expect(await liveTracks(page)).toBe(0);

  // The pill's cancel does the same.
  await record(page);
  await button(page, "Cancel voice input").click();
  await expect(button(page, "Start voice input")).toBeVisible();
  expect(await liveTracks(page)).toBe(0);
  await page.waitForTimeout(500);
  expect(requests).toHaveLength(0);
  await expect(editor(page)).toHaveValue("Keep this draft");
});

test("Escape closes an open dialog before it discards a recording", async ({
  page,
}) => {
  const requests = await mockTranscribe(page, { json: { text: heard } });
  await page.goto("/");
  await record(page);
  await page.keyboard.press("Control+Comma");
  const toggle = page.getByRole("switch", { name: "Send after speaking" });
  await expect(toggle).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(toggle).toBeHidden();
  await expect(button(page, "Stop and transcribe")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(button(page, "Start voice input")).toBeVisible();
  expect(requests).toHaveLength(0);
});

test("failures explain what to do and leave the draft alone", async ({
  page,
}, info) => {
  let reply = { status: 422, json: { error: "no-speech" } };
  await page.route("**/api/transcribe", (route) => route.fulfill(reply));
  await page.goto("/");
  await editor(page).fill("Draft");
  await record(page);
  await button(page, "Stop and transcribe").click();
  await expect(notice(page)).toContainText("Didn’t catch that. Try again.");
  await page.screenshot({ path: info.outputPath("no-speech.png") });
  await expect(editor(page)).toHaveValue("Draft");

  reply = { status: 401, json: { error: "signin" } };
  await button(page, "Try again").click();
  await expect(page.locator("[data-voice-elapsed]")).toHaveText("0:02");
  await button(page, "Stop and transcribe").click();
  await expect(notice(page)).toContainText(
    "Sign in to ChatGPT · Codex to use voice",
  );
  await button(page, "Providers").click();
  await expect(
    page.getByRole("combobox", { name: "Provider", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(notice(page)).toHaveCount(0);
  await expect(editor(page)).toHaveValue("Draft");
});

test("a blocked microphone asks for access", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException("Denied", "NotAllowedError"));
  });
  await page.goto("/");
  await button(page, "Start voice input").click();
  await expect(notice(page)).toContainText(
    "Allow microphone access to use voice",
  );
  await page.keyboard.press("Escape");
  await expect(notice(page)).toHaveCount(0);
});

test("Send after speaking submits the transcript", async ({ page }) => {
  const questions: string[] = [];
  await page.route("**/api/generate", (route) => {
    questions.push(route.request().postDataJSON().question);
    return route.abort();
  });
  await mockTranscribe(page, { json: { text: heard } });
  await page.goto("/");
  await button(page, "Settings").click();
  const toggle = page.getByRole("switch", { name: "Send after speaking" });
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  await expect(toggle).toBeChecked();
  await page.keyboard.press("Escape");
  await expect(toggle).toBeHidden();
  await record(page);
  await button(page, "Stop and transcribe").click();
  await expect.poll(() => questions).toEqual([heard]);
});

test("providers without transcription explain why the mic is off", async ({
  page,
}) => {
  const requests = await mockTranscribe(page, { json: { text: heard } });
  await page.route("**/api/providers", async (route) => {
    const { action, provider, model } = route.request().postDataJSON();
    if (action === "select")
      await route.fulfill({
        json: {
          active: { provider, model },
          models: { [provider]: model },
          keys: {},
          local: true,
          terminal: false,
        },
      });
    else
      await route.fulfill({
        json: {
          installed: true,
          connected: true,
          models: provider === "claude" ? ["sonnet"] : ["gpt-6.3-astra"],
        },
      });
  });
  await page.goto("/");
  const picker = page.getByRole("button", {
    name: /^Choose provider and model/,
  });
  await picker.click();
  // Each provider has its own tab in the picker's rail.
  await page
    .getByRole("toolbar", { name: "Providers" })
    .getByRole("button", { name: /^Claude Code/ })
    .click();
  await page.getByRole("option", { name: /^Sonnet 5\.5/ }).click();
  await expect(picker).toContainText("Sonnet 5.5");
  const mic = button(page, "Start voice input");
  await expect(mic).toHaveAttribute("aria-disabled", "true");
  await mic.hover();
  await expect(page.locator("[data-slot=tooltip-popup]")).toHaveText(
    "Voice needs Codex or an OpenAI, Groq, Mistral, xAI, OpenRouter or Gemini key",
  );
  await mic.click({ force: true });
  await expect(button(page, "Stop and transcribe")).toHaveCount(0);
  expect(requests).toHaveLength(0);

  // Holding Space explains the same thing for a moment instead of failing silently.
  await page.mouse.move(0, 0);
  await page.evaluate(() =>
    (document.activeElement as HTMLElement | null)?.blur(),
  );
  await page.keyboard.down("Space");
  await expect(notice(page)).toContainText(
    "Voice needs Codex or an OpenAI, Groq, Mistral, xAI, OpenRouter or Gemini key",
  );
  await page.keyboard.up("Space");
  await expect(button(page, "Stop and transcribe")).toHaveCount(0);
  await expect(notice(page)).toHaveCount(0, { timeout: 10_000 });
  expect(requests).toHaveLength(0);
});
