import { expect, test } from "@playwright/test";
import { layout } from "../src/lib/layout-language";
import { initial, planForLayout, serializeStore } from "../src/lib/tools";

test("counteroffer amounts animate updates only and keep an exact accessible balance", async ({
  page,
}) => {
  const store = initial();
  const decision = store.Studio.tools[0];
  decision.code = layout("counter");
  decision.plan = planForLayout(
    { ...decision.plan, invoice: 19, early: 90000n, cap: 90000n, locked: true },
    decision.code,
  );
  await page.addInitScript(
    (seed) => localStorage.setItem("what-if.demo.v1", seed),
    serializeStore(store),
  );
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const outcome = page.locator('[data-slot="offer-outcome"]');
  const numbers = outcome.locator("number-flow-react");
  await expect(numbers).toHaveCount(2);
  await expect(outcome.locator("[data-rolling]")).toHaveCount(0);
  await expect(outcome.getByText("$800", { exact: true })).toBeVisible();
  const balance = numbers.last();
  await expect(balance).toHaveAttribute("aria-hidden", "true");
  await page.getByRole("button", { name: "Use ¥163,500" }).click();
  await balance.evaluate((el) =>
    el.addEventListener("animationsstart", () => {
      requestAnimationFrame(() => {
        if (
          getComputedStyle(el).opacity === "1" &&
          getComputedStyle(el.nextElementSibling!).opacity === "0"
        )
          el.setAttribute("data-saw-roll", "true");
      });
    }),
  );
  await page.getByRole("button", { name: "Try ¥1 more" }).click();
  await expect(outcome.getByText("$799.99", { exact: true })).toBeVisible();
  await expect(balance).toHaveAttribute("data-saw-roll", "true");
  await expect(balance).toHaveCSS("opacity", "0");
  await expect(outcome.getByText("$799.99", { exact: true })).toHaveCSS(
    "opacity",
    "1",
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(numbers).toHaveCount(0);
  await page.getByRole("button", { name: "Undo ¥1" }).click();
  await expect(outcome.getByText("$800", { exact: true })).toBeVisible();
  await expect(numbers).toHaveCount(0);
});
