import { execFileSync } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { layout } from "../src/lib/layout-language";

test.use({ storageState: { cookies: [], origins: [] } });
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const saved = (page: Page) =>
  page.evaluate(() => localStorage.getItem("what-if.demo.v1"));

async function negotiate(page: Page) {
  const trial = page.locator("[data-trial]");
  const verdict = trial.locator("[data-trial-verdict]");
  await expect(verdict).toContainText("reserve holds");
  await button(page, "Move payment to Mar 19").click();
  await expect(verdict).toContainText("−$300");
  await expect(verdict).toContainText("$3,000");
  await button(page, "How much do I need early?").click();
  await expect(verdict).toContainText("exactly $800");
  await button(page, "Preview client request").click();
  await expect(trial).toContainText(
    "€1,000 by March 11 and €2,000 on March 19",
  );
  await button(page, "Client can only pay €900").click();
  await expect(verdict).toContainText("$690");
  await expect(trial).not.toContainText("Could we split");
  await button(page, "Find a cheaper camera").click();
  await expect(trial).toContainText("¥163,500");
  await expect(verdict).toContainText("exactly $800");
  await expect(verdict).toContainText("$3,110");
  await button(page, "Preview client request").click();
  await expect(trial).toContainText("€900 by March 11 and €2,100 on March 19");
  await button(page, "Try ¥1 more").click();
  await expect(verdict).toContainText("$799.99");
  await expect(button(page, "Preview client request")).toHaveCount(0);
  await button(page, "Undo ¥1").click();
  await button(page, "View sample OpenUI layout").click();
  await expect(trial.locator("pre")).toHaveText(layout("counter"));
  await expect(trial).toContainText("preset OpenUI layouts");
}

test("first launch offers an isolated trial, then saves only an explicit copy", async ({
  page,
}) => {
  const calls: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/generate")) calls.push(r.url());
  });
  await page.goto("/");
  await expect(button(page, "Try the late invoice")).toBeInViewport();
  const before = await saved(page);
  expect(before).toBeTruthy();
  await button(page, "Try the late invoice").click();
  await negotiate(page);
  expect(await saved(page)).toBe(before);
  await button(page, "Save a copy in Studio").click();
  await expect(page.locator(".verdict")).toContainText("¥163,500");
  await expect(page.locator(".draft")).toContainText("€900 by March 11");
  const prior = JSON.parse(before!);
  const after = JSON.parse((await saved(page))!);
  expect(after.Personal).toEqual(prior.Personal);
  expect(after.Studio.ledger).toEqual(prior.Studio.ledger);
  expect(after.Studio.tools.slice(0, -1)).toEqual(prior.Studio.tools);
  await page.reload();
  await expect(page.locator("[data-today]")).toBeVisible();
  await expect(button(page, "Dismiss sample")).toHaveCount(0);
  await button(page, "Open the plan").click();
  await expect(page.locator(".verdict")).toContainText("¥163,500");
  expect(calls).toEqual([]);
});

test("a narrow phone can change the date, adjust the offer and exit without saving", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  await button(page, "Try the late invoice").click();
  const before = await saved(page);
  const dialog = page.getByRole("dialog", { name: /Studio sample/ });
  const date = dialog.getByRole("slider", { name: "Client payment day" });
  await date.press("End");
  await date.press("ArrowLeft");
  await button(page, "How much do I need early?").click();
  await expect(dialog).toContainText("Mar 18");
  const advance = dialog.getByRole("slider", {
    name: "Client advance in euros",
  });
  await advance.press("ArrowLeft");
  await expect(dialog).toContainText("€999");
  await button(page, "Find a cheaper camera").click();
  await expect(dialog).toContainText("¥179,835");
  await expect(dialog).toContainText("Mar 18");
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  const scan = await new AxeBuilder({ page })
    .include("[data-trial]")
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();
  expect(scan.violations.map((v) => v.id)).toEqual([]);
  await button(page, "Back").click();
  await expect(advance).toHaveAttribute("aria-valuetext", "€999");
  await button(page, "Start over").click();
  await expect(date).toHaveAttribute("aria-valuetext", "Mar 5");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await button(page, "Dismiss sample").click();
  await expect(button(page, "Try the late invoice")).toBeVisible();
  expect(await saved(page)).toBe(before);
});

test("the single-file trial and consent-aware feedback work offline", async ({
  page,
  context,
}) => {
  test.setTimeout(60000);
  execFileSync(process.execPath, ["scripts/build-try.mjs"]);
  const url = pathToFileURL(resolve("build/daykeel-try.html")).href;
  const requests: string[] = [],
    errors: string[] = [];
  page.on("request", (req) => requests.push(req.url()));
  page.on("pageerror", (e) => errors.push(e.message));
  await context.setOffline(true);
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto(url);
  const notices = await page
    .locator("#third-party-notices")
    .evaluate((node) => (node as HTMLTemplateElement).content.textContent);
  const upstream = (await readdir("third-party")).filter((f) =>
    f.startsWith("LICENSE."),
  );
  for (const file of [
    "LICENSE",
    "NOTICE",
    ...upstream.map((f) => "third-party/" + f),
  ]) {
    // The HTML parser normalizes Windows line endings in template content.
    const source = await readFile(file, "utf8");
    expect(notices, file).toContain(source.replace(/\r\n?/g, "\n").trim());
  }
  await expect(button(page, "Move payment to Mar 19")).toBeInViewport();
  await negotiate(page);
  await button(page, "Give feedback").click();
  const write = page.getByRole("textbox", { name: /What would you do/ });
  const download = button(page, "Download .txt");
  await expect(download).toBeDisabled();
  await write.fill("Test response");
  async function response() {
    const pending = page.waitForEvent("download");
    await download.click();
    const file = await pending;
    return readFile(await file.path(), "utf8");
  }
  expect(await response()).toMatch(/Test response[\s\S]*Do not quote/);
  await page.getByRole("checkbox").check();
  expect(await response()).toContain("may quote my answers anonymously");
  await button(page, "Clear").click();
  await expect(write).toBeEmpty();
  await expect(page.getByRole("checkbox")).not.toBeChecked();
  expect(await saved(page)).toBeNull();
  expect(requests.filter((r) => r !== url && !r.startsWith("blob:"))).toEqual(
    [],
  );
  expect(errors).toEqual([]);
});
