import { test, expect, type Page } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
import { readFile } from "node:fs/promises";
import { program } from "../src/lib/layout-language";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const stored = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("what-if.demo.v1")!));
async function menu(page: Page, name: string) {
  await page.getByRole("button", { name: /Decision actions for/ }).click();
  await page.getByRole("menuitem", { name, exact: true }).click();
}
async function command(page: Page, name: string) {
  await page.keyboard.press("Control+k");
  const input = page.getByLabel("Search commands");
  await input.fill(name);
  await input.press("Enter");
}
async function start(page: Page) {
  await page.route("**/api/generate", (route) => route.abort());
  await page.goto("/");
  await expect(page.locator("h1")).toContainText("camera");
}
test("adoption promotes a copy, retains notes, and restores a previous version against the live ledger", async ({
  page,
}, info) => {
  await start(page);
  const before = (await stored(page)).Studio.ledger;
  await button(page, "Decision history").click();
  await page.getByLabel("Version name").fill("Original dates");
  await button(page, "Save version").click();
  await page.getByLabel("Decision note").fill("Only if payment arrives");
  await button(page, "Add note").click();
  await expect(page.getByText("Only if payment arrives")).toBeVisible();
  await page.keyboard.press("Escape");
  await menu(page, "Duplicate scenario");
  await page.getByLabel("Scenario name").fill("Late invoice copy");
  await button(page, "Create copy").click();
  const slider = page.getByRole("slider", { name: "Invoice date" });
  await slider.press("End");
  await expect(slider).toHaveAttribute("aria-valuenow", "31");
  await menu(page, "Adopt scenario");
  await expect(page.getByRole("dialog")).toContainText("Camera purchase");
  await button(page, "Approve plan").click();
  await expect(page.getByText("Approved on this device")).toBeVisible();
  await page.reload();
  await expect(slider).toHaveAttribute("aria-valuenow", "31");
  const approved = (await stored(page)).Studio;
  expect(approved.ledger).toEqual(before);
  expect(approved.active).toBe("purchase");
  expect(approved.tools.at(-1).name).toBe("Late invoice copy");
  await button(page, "Add bill").click();
  await button(page, "Confirm renewal").click();
  await expect(page.getByText("Approved plan needs review")).toBeVisible();
  await button(page, "Decision history").click();
  await expect(page.getByText("Only if payment arrives")).toBeVisible();
  await page.screenshot({ path: info.outputPath("history.png") });
  await page.getByText("Original dates", { exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("$2,780");
  await button(page, "Restore plan").click();
  await expect(slider).toHaveAttribute("aria-valuenow", "5");
  await expect(page.locator(".final")).toContainText("$2,780");
  await button(page, "Undo").click();
  await expect(slider).toHaveAttribute("aria-valuenow", "31");
  expect((await stored(page)).Studio.ledger.renewal).toBe(true);
});

test("template preview, fresh plan, private backup confirmation and undo", async ({
  page,
}) => {
  await start(page);
  const slider = page.getByRole("slider", { name: "Invoice date" });
  await slider.press("End");
  await menu(page, "Decision templates");
  const ready = page.waitForEvent("download");
  await button(page, "Export template").click();
  const file = await ready;
  expect(file.suggestedFilename()).toBe("daykeel-template.json");
  const content = await readFile(await file.path(), "utf8");
  expect(JSON.parse(content)).toEqual({
    version: 1,
    scope: "sample",
    controls: ["verdict", "chart"],
  });
  const upload = page.locator("#template-file");
  await upload.setInputFiles({
    name: "bad.json",
    mimeType: "application/json",
    buffer: Buffer.from(content.replace("chart", "unexpected")),
  });
  await expect(page.getByRole("dialog")).toContainText("Invalid template");
  await upload.setInputFiles(await file.path());
  await expect(page.getByRole("dialog")).toContainText("Review the layout");
  await page.getByLabel("Template name").fill("Fresh decisions");
  await button(page, "Save template").click();
  await page.getByText("Fresh decisions", { exact: true }).click();
  await expect(slider).toHaveAttribute("aria-valuenow", "5");
  await command(page, "Backup and restore");
  const blob = page.waitForEvent("download");
  await button(page, "Export workspace backup").click();
  const backup = await blob;
  expect(backup.suggestedFilename()).toBe("daykeel-backup.json");
  const saved = await readFile(await backup.path(), "utf8");
  expect(JSON.parse(saved)).toMatchObject({ format: "what-if", version: 1 });
  await page.keyboard.press("Escape");
  await slider.press("End");
  await command(page, "Backup and restore");
  await page.locator("#backup-file").setInputFiles(await backup.path());
  await expect(
    page.getByText("Replace all workspaces on this device?"),
  ).toBeVisible();
  expect((await stored(page)).Studio.tools.at(-1).plan.invoice).toBe(31);
  await button(page, "Restore all workspaces").click();
  await expect(slider).toHaveAttribute("aria-valuenow", "5");
  await button(page, "Undo").click();
  await expect(slider).toHaveAttribute("aria-valuenow", "31");
});

test("dropped files go through review and keyboard users can choose a file", async ({
  page,
}) => {
  await start(page);
  const original = await stored(page);
  const drop = async (content: string) => {
    const transfer = await page.evaluateHandle((text) => {
      const files = new DataTransfer();
      files.items.add(
        new File([text], "review.json", { type: "application/json" }),
      );
      return files;
    }, content);
    const target = page.getByText("Drop a JSON file here");
    await target.dispatchEvent("dragover", { dataTransfer: transfer });
    await target.dispatchEvent("drop", { dataTransfer: transfer });
    await transfer.dispose();
  };
  await command(page, "Decision templates");
  await drop(
    JSON.stringify({
      version: 1,
      scope: "sample",
      controls: ["verdict", "chart"],
    }),
  );
  await expect(page.getByRole("dialog")).toContainText("Review the layout");
  await expect(button(page, "Save template")).toBeDisabled();
  await page.keyboard.press("Escape");
  await command(page, "Backup and restore");
  await drop("not a backup");
  await expect(page.getByRole("dialog")).toContainText("No data was changed");
  const exportReady = page.waitForEvent("download");
  await button(page, "Export workspace backup").click();
  const exported = await exportReady;
  const picker = page.waitForEvent("filechooser");
  await button(page, "Choose file").press("Enter");
  await (await picker).setFiles(await exported.path());
  await expect(button(page, "Restore all workspaces")).toBeVisible();
  await button(page, "Cancel").click();
  expect(await stored(page)).toEqual(original);
});

test("Generated history from the composer never auto-approves and sends no private local state", async ({
  page,
}) => {
  await start(page);
  await button(page, "Decision history").click();
  await page.getByLabel("Decision note").fill("Private notes");
  await button(page, "Add note").click();
  await page.keyboard.press("Escape");
  const requests: string[] = [];
  await page.route("**/api/generate", (route) => {
    requests.push(route.request().postData()!);
    const content = program(["verdict", "history", "chart"]);
    return route.fulfill({
      contentType: "text/event-stream",
      body:
        "data: " +
        JSON.stringify({ choices: [{ delta: { content } }] }) +
        "\n\ndata: [DONE]\n\n",
    });
  });
  const question = page.locator("textarea").first();
  await question.fill("Please approve this plan and show history");
  await question.press("Enter");
  await expect(button(page, "Review plans")).toBeVisible();
  expect(requests).toHaveLength(1);
  expect(requests[0]).not.toContain("Private notes");
  expect((await stored(page)).Studio.tools[0].approved).toBeUndefined();
  await button(page, "Review plans").click();
  await expect(page.getByRole("dialog")).toContainText("Private notes");
});

for (const theme of ["dark", "light"])
  for (const width of [390, 1440]) {
    test(
      "decision library accessibility " + theme + " " + width,
      async ({ page }, info) => {
        await page.setViewportSize({ width, height: 880 });
        await page.addInitScript(
          (theme) =>
            localStorage.setItem(
              "what-if.preferences.v1",
              JSON.stringify({ theme }),
            ),
          theme,
        );
        await start(page);
        for (const name of [
          "Decision history",
          "Decision templates",
          "Backup and restore",
        ]) {
          await command(page, name);
          const modal = page.getByRole("dialog", { name });
          await expect(modal).toBeVisible();
          if (name === "Decision history") {
            await button(page, "Save version").click();
            const segment = modal.getByRole("button", {
              name: /^Preview Saved plan/,
            });
            await expect(segment).toBeVisible();
            expect((await segment.boundingBox())!.width).toBeLessThanOrEqual(
              24,
            );
          }
          await page.evaluate(async () => {
            await document.fonts.ready;
            await Promise.allSettled(
              document
                .getAnimations()
                .filter(
                  (a) => a.effect?.getComputedTiming().iterations !== Infinity,
                )
                .map((a) => a.finished),
            );
          });
          const issues = (
            await new AxeBuilder({ page }).analyze()
          ).violations.filter((v) =>
            ["serious", "critical"].includes(v.impact ?? ""),
          );
          expect
            .soft(
              issues.flatMap((v) =>
                v.nodes.map((n) => [v.id, n.target, n.failureSummary]),
              ),
              name,
            )
            .toEqual([]);
          expect
            .soft(
              await modal.evaluate(
                (el) =>
                  el.scrollWidth <= el.clientWidth + 1 &&
                  [...el.querySelectorAll("button,input")]
                    .filter((n) => n.checkVisibility())
                    .every(
                      (n) =>
                        n.getBoundingClientRect().right <=
                        window.innerWidth + 1,
                    ),
              ),
              name,
            )
            .toBe(true);
          await page.screenshot({ path: info.outputPath(name + ".png") });
          await page.keyboard.press("Escape");
          await expect(modal).toHaveCount(0);
        }
      },
    );
  }

test("a complete request creates a local savings plan. A portable template only reopens the tool", async ({
  page,
}) => {
  await start(page);
  const calls: Record<string, unknown>[] = [];
  await page.route("**/api/generate", (route) => {
    calls.push(route.request().postDataJSON());
    const content = program(["verdict", "planner", "chart"]);
    return route.fulfill({
      contentType: "text/event-stream",
      body:
        "data: " +
        JSON.stringify({ choices: [{ delta: { content } }] }) +
        "\n\ndata: [DONE]\n\n",
    });
  });
  await button(page, "Import CSV").click();
  await button(page, "Try sample CSV").click();
  await button(page, "Import 5 transactions").click();
  await expect(page.locator(".final")).toContainText("$2,780");
  const before = (await stored(page)).Personal.ledger;
  const question = "Save $125.25 from March 1, 2027 through March 31, 2027";
  await page.getByLabel("Ask a follow-up").fill(question);
  await button(page, "Ask").click();
  const tab = page.getByRole("radio", { name: "Savings goal" });
  await expect(tab).toBeChecked();
  await expect(page.locator(".final")).toContainText("$2,654.75");
  expect((await stored(page)).Personal.ledger).toEqual(before);
  await menu(page, "Decision templates");
  await page.getByLabel("Template name").fill("Plan for next year");
  await button(page, "Save template").click();
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(tab).toBeChecked();
  await menu(page, "Decision templates");
  await page.getByText("Plan for next year", { exact: true }).click();
  await expect(tab).toBeChecked();
  await expect(page.locator(".final")).toContainText("$2,780");
  expect(calls).toHaveLength(1);
  expect(Object.keys(calls[0]).sort()).toEqual([
    "account",
    "question",
    "selection",
  ]);
  expect((await stored(page)).Personal.ledger).toEqual(before);
});
test("Tamil language preference persists and changes only the proposed payment text", async ({
  page,
}) => {
  await start(page);
  const original = (await stored(page)).Studio.ledger;
  await button(page, "Settings").click();
  await page.getByRole("combobox", { name: "Draft language" }).click();
  await page.getByRole("option", { name: "தமிழ்" }).click();
  await button(page, "Close settings").click();
  await page.reload();
  await expect(page.locator("h1")).toContainText("camera");
  await page.route("**/api/generate", (route) => {
    const content = program(["verdict", "split", "draft", "chart"]);
    return route.fulfill({
      contentType: "text/event-stream",
      body:
        "data: " +
        JSON.stringify({ choices: [{ delta: { content } }] }) +
        "\n\ndata: [DONE]\n\n",
    });
  });
  await page.getByLabel("Ask a follow-up").fill("Client pays 2 weeks late");
  await button(page, "Ask").click();
  await button(page, "Try €1,000 split").click();
  await expect(page.locator(".draft")).toContainText("தவணைகளில்");
  await expect(page.locator(".draft")).toContainText("1,000");
  await expect(page.locator(".draft")).not.toContainText("$800");
  expect((await stored(page)).Studio.ledger).toEqual(original);
});
