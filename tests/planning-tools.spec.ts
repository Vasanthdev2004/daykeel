import { test, expect, type Page } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";

test.use({ storageState: { cookies: [], origins: [] } });
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const snapshot = (p: Page) =>
  p.evaluate(() => localStorage.getItem("what-if.demo.v1"));
const tool = (p: Page, name: string) =>
  p
    .getByRole("navigation", { name: "Planning tools" })
    .getByRole("button", { name, exact: true });
const back = (p: Page) => button(p, "Back to Today").click();
const approve = (p: Page) => button(p, "Approve change").click();

test.describe("touch chart interaction", () => {
  test.use({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 750 },
  });
  test("vertical scroll preserves the day and horizontal scrubbing changes it", async ({
    page,
  }) => {
    await page.goto("/");
    const client = await page.context().newCDPSession(page);
    const scroll = page.locator("[data-work-scroll]");
    async function drag(
      chart: ReturnType<Page["locator"]>,
      widthFraction: number,
      dy: number,
    ) {
      await chart.evaluate((el) => el.scrollIntoView({ block: "center" }));
      await expect(chart).toHaveCSS("touch-action", "pan-y");
      const box = (await chart.boundingBox())!;
      const dx = box.width * widthFraction;
      const x = box.x + box.width * 0.35,
        y = box.y + box.height * 0.55;
      const before = await scroll.evaluate((el) => el.scrollTop);
      await client.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x, y }],
      });
      for (let i = 1; i <= 10; i++)
        await client.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [{ x: x + (dx * i) / 10, y: y + (dy * i) / 10 }],
        });
      await client.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
      if (dy)
        await expect
          .poll(() => scroll.evaluate((el) => el.scrollTop))
          .toBeGreaterThan(before);
    }
    await tool(page, "Financial replay").tap();
    const chart = page.locator("[data-replay-chart]");
    const date = page.locator("[data-replay-date]");
    await expect(date).toHaveText("Mar 1");
    // End at 80% of the March timeline, 24 days past March 1.
    await drag(chart, 0.45, 0);
    await expect(date).toHaveText("Mar 25");
    await drag(chart, 0, -145);
    await expect(date).toHaveText("Mar 25");
    await page.locator("[data-mobile-tab=today]").tap();
    const trend = page
      .getByRole("slider", { name: "Inspect chart values" })
      .first();
    await expect(trend).toBeVisible();
    await expect(trend).not.toHaveAttribute("aria-valuenow", "1");
    await drag(trend, -0.35, 0);
    await expect(trend).toHaveAttribute("aria-valuenow", "1");
    await drag(trend, 0, -145);
    await expect(trend).toHaveAttribute("aria-valuenow", "1");
    await client.detach();
  });
});

test("stress grid protects the purchase without moving the expected invoice", async ({
  page: p,
}, info) => {
  await p.goto("/");
  await tool(p, "Stress test").click();
  const before = await snapshot(p);
  await expect(p.locator("[data-stress-cell]")).toHaveCount(195);
  await expect(p.locator("[data-stress-result]")).toContainText("$1,100");
  await expect(p.locator("[data-stress-summary]")).toContainText("6 days");
  await p.screenshot({ path: info.outputPath("stress.png") });
  await p.locator("[data-stress-protect]").click();
  await expect(p.locator("[data-stress-result]")).toHaveAttribute(
    "data-stress-result",
    "holds",
  );
  await p.locator("[data-stress-review]").click();
  await expect(button(p, "Approve change")).toBeVisible();
  expect(await snapshot(p)).toBe(before);
  await approve(p);
  await expect
    .poll(
      async () =>
        JSON.parse((await snapshot(p))!).Studio.tools[0].plan.purchase,
    )
    .toBe(20);
  expect(JSON.parse((await snapshot(p))!).Studio.tools[0].plan.invoice).toBe(5);
});

test("basket keeps fixed dates, previews the shortfall and carries approved items into replay and calendar", async ({
  page: p,
}, info) => {
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto("/");
  await tool(p, "Can I buy both?").click();
  const before = await snapshot(p);
  await expect(p.locator("[data-basket-result]")).toContainText(
    "$50 below reserve",
  );
  await expect(p.locator("[data-basket-suggestion]")).toContainText(
    "Move Tripod from Mar 2 to Mar 6",
  );
  await p.screenshot({ path: info.outputPath("basket.png") });
  await button(p, "Keep date for item 2").click();
  await expect(p.locator("[data-basket-suggestion]")).toContainText(
    "Move Portrait lens",
  );
  await button(p, "Try these dates").click();
  await expect(p.locator("[data-basket-result]")).toHaveAttribute(
    "data-basket-result",
    "holds",
  );
  await button(p, "Review basket").click();
  await button(p, "Reject").click();
  expect(await snapshot(p)).toBe(before);
  await button(p, "Review basket").click();
  await approve(p);
  await expect(p.locator("[data-today-upcoming]")).toContainText(
    "Portrait lens",
  );
  await p.reload();
  await tool(p, "Financial replay").click();
  await p.locator("[data-replay-event='basket:1']").click();
  await expect(p.locator("[data-replay-balance]")).toContainText("$1,950");
  await p.locator("[data-mobile-tab='calendar']").click();
  await expect(p.locator("[data-calendar-agenda]")).toContainText("Tripod");
  await p.locator("[data-mobile-tab='today']").click();
  await tool(p, "Can I buy both?").click();
  await button(p, "Clear basket").click();
  await button(p, "Review removal").click();
  await approve(p);
  await expect(p.locator("[data-today-upcoming] li")).toHaveCount(3);
});

test("a screenshot goes through real local OCR, price review, basket and approval", async ({
  page: p,
}, info) => {
  test.setTimeout(90000);
  const requests: string[] = [];
  p.on("request", (r) => {
    if (r.method() === "POST" || !r.url().startsWith("http://127.0.0.1:3089/"))
      requests.push(r.url());
  });
  await p.goto("/");
  await tool(p, "Snap & Plan").click();
  const before = await snapshot(p);
  const receipt = await p.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1100;
    canvas.height = 520;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "black";
    ctx.font = "bold 62px Arial";
    ctx.fillText("Studio Supply", 65, 115);
    ctx.font = "50px Arial";
    ctx.fillText("Tripod", 65, 245);
    ctx.font = "bold 64px Arial";
    ctx.fillText("TOTAL   $319.50", 65, 410);
    return canvas.toDataURL().split(",")[1];
  });
  await p.locator("[data-snap-file]").setInputFiles({
    name: "order.png",
    mimeType: "image/png",
    buffer: Buffer.from(receipt, "base64"),
  });
  await expect(p.getByLabel("Price", { exact: true })).toHaveValue("319.50", {
    timeout: 50000,
  });
  await p.screenshot({ path: info.outputPath("review.png") });
  await p.getByLabel("Item name", { exact: true }).fill("Studio tripod");
  await p.getByLabel("Price", { exact: true }).fill("325.25");
  await button(p, "Check affordability").click();
  await expect(p.locator("[data-basket-result]")).toContainText("$325.25");
  await button(p, "Review basket").click();
  expect(await snapshot(p)).toBe(before);
  await approve(p);
  await expect(p.locator("[data-today-upcoming]")).toContainText(
    "Studio tripod",
  );
  expect(
    requests.filter((url) => url.includes("/api/") || /^https:\/\//.test(url)),
  ).toEqual([]);
});

test("replay plays, pauses, scrubs and steps through posted amounts without saving", async ({
  page: p,
}, info) => {
  await p.goto("/");
  await tool(p, "Financial replay").click();
  const before = await snapshot(p);
  const balance = p.locator("[data-replay-balance]");
  await expect(balance).toContainText("$2,500");
  await button(p, "Next event").click();
  await expect(balance).toContainText("$5,800");
  await button(p, "Playback speed 1×").click();
  await button(p, "Play replay").click();
  await expect(p.locator("[data-replay-date]")).not.toHaveText("Mar 5");
  await button(p, "Pause replay").click();
  await p.locator("[data-replay-event='rent']").click();
  await expect(balance).toContainText("$3,000");
  await p.screenshot({ path: info.outputPath("replay.png") });
  await p.getByRole("slider", { name: "Replay date" }).press("Home");
  await expect(balance).toContainText("$2,500");
  await back(p);
  expect(await snapshot(p)).toBe(before);
});

test("all four tools fit and have accessible controls on a narrow phone", async ({
  page: p,
}, info) => {
  test.setTimeout(90000);
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.setViewportSize({ width: 360, height: 800 });
  await p.goto("/");
  await expect(
    p.getByRole("navigation", { name: "Planning tools" }),
  ).toBeVisible();
  await p.screenshot({ path: info.outputPath("today.png") });
  for (const name of [
    "Stress test",
    "Snap & Plan",
    "Can I buy both?",
    "Financial replay",
  ]) {
    await tool(p, name).click();
    const area = p.locator("[data-today-tool]");
    await expect(area).toBeVisible();
    // Measure contrast after the workspace's tab-switch fade is complete.
    await expect(area.locator("..")).toHaveCSS("opacity", "1");
    await expect(area.getByRole("heading", { level: 2 })).toHaveText(name);
    if (name === "Can I buy both?") {
      const price = p.getByLabel("Item 1 price in USD");
      await price.fill("1200.25");
      expect(
        await price.evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBeLessThanOrEqual(1);
    }
    await p.screenshot({ path: info.outputPath(name.split(" ")[0] + ".png") });
    expect
      .soft(await area.evaluate((el) => el.scrollWidth - el.clientWidth), name)
      .toBeLessThanOrEqual(1);
    const scan = await new AxeBuilder({ page: p })
      .include("[data-today-tool]")
      .withTags(["wcag2a", "wcag2aa"])
      .analyze();
    expect
      .soft(
        scan.violations.map((v) => [v.id, v.nodes[0].target]),
        name,
      )
      .toEqual([]);
    await back(p);
  }
  expect(errors).toEqual([]);
});
