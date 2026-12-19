import { expect, test, type Page, type Request } from "@playwright/test";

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
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
// The non-chat composer label is stable; Ask Daykeel renames only the chat one.
const editor = (page: Page) => page.getByLabel("Ask a follow-up");
const notice = (page: Page) => page.locator("[data-voice-notice]");
const elapsed = (page: Page) => page.locator("[data-voice-elapsed]");
const scroller = (page: Page) => page.locator("[data-work-scroll]");
// Longer than the hold threshold, so a release after it is a hold, not a tap.
const past = 600;

// Every microphone stream the page opens, so tests can prove one never opened
// and that each one was released.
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
const streams = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { voiceStreams: MediaStream[] }).voiceStreams,
  );
const opened = async (page: Page) => (await streams(page)).length;
const liveTracks = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as { voiceStreams: MediaStream[] }).voiceStreams
        .flatMap((stream) => stream.getTracks())
        .filter((track) => track.readyState === "live").length,
  );

async function mockTranscribe(page: Page) {
  const requests: Request[] = [];
  await page.route("**/api/transcribe", async (route) => {
    requests.push(route.request());
    await route.fulfill({ json: { text: heard } });
  });
  return requests;
}

async function open(page: Page) {
  await trackMicrophone(page);
  const requests = await mockTranscribe(page);
  await page.goto("/");
  await expect(button(page, "Start voice input")).toBeVisible();
  return requests;
}

// Nothing focused: Space has no job of its own.
const blur = (page: Page) =>
  page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

// A hold too short or blocked leaves voice idle and never opens the microphone.
async function expectNoRecording(page: Page) {
  await page.waitForTimeout(300);
  await expect(button(page, "Start voice input")).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
  expect(await opened(page)).toBe(0);
}

test("holding Space on the page records and letting go transcribes", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1280, height: 520 });
  const requests = await open(page);
  // The workspace scrolls, so a Space it didn't own would move it.
  const area = scroller(page);
  expect(
    await area.evaluate((el) => el.scrollHeight > el.clientHeight),
  ).toBeTruthy();
  await area.focus();

  await page.keyboard.down("Space");
  await expect(button(page, "Stop and transcribe")).toBeVisible();
  await expect(notice(page)).toContainText("Release Space to transcribe");
  await expect(
    page.locator("[aria-live=polite]", {
      hasText: "Recording. Release Space to transcribe, or press Escape",
    }),
  ).toBeAttached();
  // Key repeats while held change nothing.
  for (let i = 0; i < 3; i++) await page.keyboard.down("Space");
  await expect(elapsed(page)).toHaveText("0:02");
  await page.screenshot({ path: info.outputPath("holding.png") });
  await page.keyboard.up("Space");

  await expect(editor(page)).toHaveValue(heard);
  await expect(button(page, "Start voice input")).toBeVisible();
  expect(requests).toHaveLength(1);
  expect(await area.evaluate((el) => el.scrollTop)).toBe(0);
  expect(await liveTracks(page)).toBe(0);
});

test("a quick tap of Space neither records nor scrolls", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 520 });
  const requests = await open(page);
  const area = scroller(page);
  await area.focus();
  await page.keyboard.press("Space");
  await expectNoRecording(page);
  expect(await area.evaluate((el) => el.scrollTop)).toBe(0);

  await blur(page);
  await page.keyboard.press("Space");
  await expectNoRecording(page);
  expect(requests).toHaveLength(0);
});

test("holding Space in the empty message box talks and leaves no spaces", async ({
  page,
}) => {
  const requests = await open(page);
  await editor(page).focus();
  await page.keyboard.down("Space");
  await expect(button(page, "Stop and transcribe")).toBeVisible();
  // The space the key typed before the threshold is gone.
  await expect(editor(page)).toHaveValue("");
  for (let i = 0; i < 3; i++) await page.keyboard.down("Space");
  await expect(editor(page)).toHaveValue("");
  await expect(notice(page)).toContainText("Release Space to transcribe");
  await expect(elapsed(page)).toHaveText("0:02");
  await page.keyboard.up("Space");
  await expect(editor(page)).toHaveValue(heard);
  await expect(editor(page)).toBeFocused();
  expect(requests).toHaveLength(1);
});

test("Space types as usual in a message with text or between letters", async ({
  page,
}) => {
  const requests = await open(page);
  await editor(page).fill("Pay rent");
  await editor(page).press("End");
  await page.keyboard.down("Space");
  await page.waitForTimeout(past);
  await page.keyboard.down("Space");
  await page.keyboard.up("Space");
  await expect(editor(page)).toHaveValue("Pay rent  ");
  await expectNoRecording(page);

  // A tap in an empty message box types its space.
  await editor(page).fill("");
  await page.keyboard.press("Space");
  await expectNoRecording(page);
  await expect(editor(page)).toHaveValue(" ");

  // A typist rolling from Space into the next letter keeps typing.
  await editor(page).fill("");
  await page.keyboard.down("Space");
  await page.keyboard.down("a");
  await page.waitForTimeout(past);
  await page.keyboard.up("Space");
  await page.keyboard.up("a");
  await expect(editor(page)).toHaveValue(" a");
  await expectNoRecording(page);
  expect(requests).toHaveLength(0);
});

test("Space on a focused button presses the button instead", async ({
  page,
}) => {
  await open(page);
  await button(page, "Settings").focus();
  await page.keyboard.down("Space");
  await page.waitForTimeout(past);
  await page.keyboard.up("Space");
  await expect(
    page.getByRole("switch", { name: "Hold Space to talk" }),
  ).toBeVisible();
  expect(await opened(page)).toBe(0);
});

test("an open dialog keeps Space", async ({ page }) => {
  await open(page);
  await page.keyboard.press("Control+Comma");
  const toggle = page.getByRole("switch", { name: "Hold Space to talk" });
  await expect(toggle).toBeVisible();
  // With focus on no control, only the open dialog stops the hold.
  await blur(page);
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe(
    "BODY",
  );
  await page.keyboard.down("Space");
  await page.waitForTimeout(past);
  await page.keyboard.up("Space");
  await expect(toggle).toBeVisible();
  expect(await opened(page)).toBe(0);
  await page.keyboard.press("Escape");
  await expect(toggle).toBeHidden();
  await expectNoRecording(page);
});

test("turning off Hold Space to talk leaves Space alone", async ({ page }) => {
  await open(page);
  const mic = button(page, "Start voice input");
  await mic.hover();
  await expect(page.locator("[data-slot=tooltip-popup]")).toContainText(
    "Or hold Space to talk",
  );
  await button(page, "Settings").click();
  const toggle = page.getByRole("switch", { name: "Hold Space to talk" });
  await expect(toggle).toBeChecked();
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await page.keyboard.press("Escape");
  await expect(toggle).toBeHidden();

  await blur(page);
  await page.keyboard.down("Space");
  await page.waitForTimeout(past);
  await page.keyboard.up("Space");
  await expectNoRecording(page);
  await page.mouse.move(0, 0);
  await mic.hover();
  await expect(page.locator("[data-slot=tooltip-popup]")).toHaveText(
    "Voice input",
  );
});

test("leaving the window while holding Space transcribes what was said", async ({
  page,
}) => {
  const requests = await open(page);
  await blur(page);
  await page.keyboard.down("Space");
  await expect(elapsed(page)).toHaveText("0:02");
  // Keyup never arrives in a window that lost focus.
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await expect(editor(page)).toHaveValue(heard);
  await page.keyboard.up("Space");
  await page.waitForTimeout(300);
  expect(requests).toHaveLength(1);
  expect(await liveTracks(page)).toBe(0);

  // Hiding the tab does the same.
  await editor(page).fill("");
  await blur(page);
  await page.keyboard.down("Space");
  await expect(elapsed(page)).toHaveText("0:02");
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(editor(page)).toHaveValue(heard);
  await page.keyboard.up("Space");
  expect(requests).toHaveLength(2);
  expect(await liveTracks(page)).toBe(0);
});

test("with Send after speaking on, letting go of Space sends", async ({
  page,
}) => {
  const questions: string[] = [];
  await page.route("**/api/generate", (route) => {
    questions.push(route.request().postDataJSON().question);
    return route.abort();
  });
  await open(page);
  await button(page, "Settings").click();
  await page.getByRole("switch", { name: "Send after speaking" }).click();
  await page.keyboard.press("Escape");
  await blur(page);
  await page.keyboard.down("Space");
  await expect(notice(page)).toContainText("Release Space to send");
  await expect(elapsed(page)).toHaveText("0:02");
  await page.keyboard.up("Space");
  await expect.poll(() => questions).toEqual([heard]);
});

test("a hold too short to carry speech ends without an error", async ({
  page,
}) => {
  const requests = await open(page);
  await blur(page);
  await page.keyboard.down("Space");
  // Checked every frame, so the release lands well inside the shortest hold.
  await page.waitForFunction(
    () => document.querySelector('[aria-label="Stop and transcribe"]'),
    null,
    { polling: "raf" },
  );
  await page.keyboard.up("Space");
  await expect(button(page, "Start voice input")).toBeVisible();
  await page.waitForTimeout(500);
  await expect(notice(page)).toHaveCount(0);
  expect(requests).toHaveLength(0);
  expect(await liveTracks(page)).toBe(0);
  await expect(editor(page)).toHaveValue("");

  // Escape discards a longer hold, and letting go afterwards sends nothing.
  await page.keyboard.down("Space");
  await expect(elapsed(page)).toHaveText("0:01");
  await page.keyboard.press("Escape");
  await expect(button(page, "Start voice input")).toBeVisible();
  await page.keyboard.up("Space");
  await page.waitForTimeout(500);
  await expect(notice(page)).toHaveCount(0);
  expect(requests).toHaveLength(0);
  expect(await liveTracks(page)).toBe(0);
});

test("letting go while the microphone opens sends nothing", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const open = navigator.mediaDevices.getUserMedia.bind(
      navigator.mediaDevices,
    );
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      await new Promise((resolve) => setTimeout(resolve, 800));
      return open(constraints);
    };
  });
  const requests = await open(page);
  await blur(page);
  await page.keyboard.down("Space");
  await expect(button(page, "Starting microphone…")).toBeVisible();
  await page.keyboard.up("Space");
  await expect.poll(() => opened(page)).toBe(1);
  await expect(button(page, "Start voice input")).toBeVisible();
  await page.waitForTimeout(300);
  await expect(notice(page)).toHaveCount(0);
  expect(await liveTracks(page)).toBe(0);
  expect(requests).toHaveLength(0);
});

test("a dialog opened during a hold keeps focus and nothing sends behind it", async ({
  page,
}) => {
  const questions: string[] = [];
  await page.route("**/api/generate", (route) => {
    questions.push(route.request().postDataJSON().question);
    return route.abort();
  });
  const requests = await open(page);
  await button(page, "Settings").click();
  await page.getByRole("switch", { name: "Send after speaking" }).click();
  await page.keyboard.press("Escape");
  // The modal hides the composer from role and label queries.
  const draft = page.locator('[data-slot="composer-host"] textarea');
  const inDialog = () =>
    page.evaluate(() => !!document.activeElement?.closest("[role=dialog]"));

  await blur(page);
  await page.keyboard.down("Space");
  await expect(elapsed(page)).toHaveText("0:01");
  await page.keyboard.press("Control+Comma");
  await expect(
    page.getByRole("switch", { name: "Hold Space to talk" }),
  ).toBeVisible();
  await page.keyboard.up("Space");
  // The transcript waits in the draft; focus and the question stay put.
  await expect(draft).toHaveValue(heard);
  expect(requests).toHaveLength(1);
  await page.waitForTimeout(300);
  expect(await inDialog()).toBe(true);
  expect(questions).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(editor(page)).toHaveValue(heard);

  // The command palette keeps its search field the same way.
  await editor(page).fill("");
  await blur(page);
  await page.keyboard.down("Space");
  await expect(elapsed(page)).toHaveText("0:01");
  await page.keyboard.press("Control+k");
  const search = page.getByRole("combobox", { name: "Search commands" });
  await expect(search).toBeFocused();
  await page.keyboard.up("Space");
  await expect(draft).toHaveValue(heard);
  await page.waitForTimeout(300);
  await expect(search).toBeFocused();
  expect(questions).toEqual([]);
});

test("the privacy note stays until a clip is actually sent", async ({
  page,
}) => {
  const note = "Audio goes to ChatGPT · Codex for transcription";
  const read = () =>
    page.evaluate(() =>
      Object.keys(localStorage).filter((key) => key.includes("voice-notice")),
    );
  const requests = await open(page);
  await blur(page);
  // A hold too short to send discards the clip, so the note isn't used up.
  // Checked every frame, so the release lands well inside the shortest hold.
  await page.keyboard.down("Space");
  await page.waitForFunction(
    (note) =>
      document.querySelector('[aria-label="Stop and transcribe"]') &&
      document
        .querySelector("[data-voice-notice]")
        ?.textContent?.includes(note),
    note,
    { polling: "raf" },
  );
  await page.keyboard.up("Space");
  await expect(button(page, "Start voice input")).toBeVisible();
  expect(requests).toHaveLength(0);
  expect(await read()).toEqual([]);

  await page.keyboard.down("Space");
  await expect(elapsed(page)).toHaveText("0:01");
  await expect(notice(page)).toContainText(note);
  await page.keyboard.up("Space");
  await expect(editor(page)).toHaveValue(heard);
  expect(requests).toHaveLength(1);
  expect(await read()).toEqual(["what-if.voice-notice.v1:codex"]);

  await blur(page);
  await page.keyboard.down("Space");
  await expect(elapsed(page)).toHaveText("0:01");
  await expect(notice(page)).not.toContainText(note);
  await page.keyboard.press("Escape");
  await page.keyboard.up("Space");
});

test("Space on the page stays put while the last clip transcribes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 520 });
  await trackMicrophone(page);
  await page.route("**/api/transcribe", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    await route.fulfill({ json: { text: heard } }).catch(() => {});
  });
  await page.goto("/");
  const area = scroller(page);
  await area.focus();
  await page.keyboard.down("Space");
  await expect(elapsed(page)).toHaveText("0:01");
  await page.keyboard.up("Space");
  await expect(button(page, "Transcribing…")).toBeVisible();

  // A tap, then a hold with key repeats, while voice is still busy.
  await page.keyboard.press("Space");
  await page.keyboard.down("Space");
  for (let i = 0; i < 3; i++) await page.keyboard.down("Space");
  await page.keyboard.up("Space");
  expect(await area.evaluate((el) => el.scrollTop)).toBe(0);
  await expect(editor(page)).toHaveValue(heard);
  expect(await opened(page)).toBe(1);
});

test("keys typed while the message box records stay out of the question", async ({
  page,
}) => {
  const requests = await open(page);
  await editor(page).focus();
  await page.keyboard.down("Space");
  await expect(elapsed(page)).toHaveText("0:01");
  await page.keyboard.press("a");
  await page.keyboard.press("Shift+B");
  await expect(editor(page)).toHaveValue("");
  await page.keyboard.up("Space");
  await expect(editor(page)).toHaveValue(heard);
  expect(requests).toHaveLength(1);
});

test("a narrow window keeps the composer compact through a hold", async ({
  page,
}) => {
  await page.setViewportSize({ width: 460, height: 800 });
  await open(page);
  const form = page.locator('[data-slot="composer-host"] form');
  await expect(form).toHaveAttribute("data-compact", "true");
  // Every layout change from the first keydown until recording starts.
  await form.evaluate((el) => {
    const seen: boolean[] = [];
    Object.assign(window, { compactSeen: seen });
    new MutationObserver(() =>
      seen.push(el.hasAttribute("data-compact")),
    ).observe(el, { attributes: true, attributeFilter: ["data-compact"] });
  });
  await editor(page).focus();
  await page.keyboard.down("Space");
  await expect(elapsed(page)).toHaveText("0:01");
  expect(
    await page.evaluate(
      () => (window as unknown as { compactSeen: boolean[] }).compactSeen,
    ),
  ).toEqual([]);
  await expect(form).toHaveAttribute("data-compact", "true");
  await page.keyboard.up("Space");
  await expect(editor(page)).toHaveValue(heard);
  await expect(form).not.toHaveAttribute("data-compact");
});
