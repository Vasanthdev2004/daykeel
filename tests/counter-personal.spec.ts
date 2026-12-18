import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { initial, serializeStore } from "../src/lib/tools";

function editorScenario() {
  const store = initial();
  store.current = "Personal";
  const workspace = store.Personal;
  workspace.ledger = {
    ...workspace.ledger,
    accountCurrency: "INR",
    opening: 5000000n,
    reserve: 1500000n,
    transactions: [
      {
        id: "editing",
        date: "2027-05-18",
        amount: 6000000n,
        currency: "INR",
        label: "Editing fee",
        status: "planned",
        kind: "invoice",
        source: "Manual",
      },
      {
        id: "rent",
        date: "2027-05-10",
        amount: -2500000n,
        currency: "INR",
        label: "Rent",
        status: "planned",
        kind: "bill",
        source: "Manual",
      },
    ],
  };
  workspace.active = "timing";
  const timing = workspace.tools.find((item) => item.id === workspace.active)!;
  timing.plan.price = 3000000n;
  timing.plan.personal = {
    spendOn: "2027-05-07",
    paymentId: "editing",
    advance: { date: "2027-05-09", amount: 2000000n },
  };
  return serializeStore(store);
}

test("Personal converts a smaller rupee advance into a verified budget and private draft", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  const generations: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/api/generate"))
      generations.push(request.url());
  });
  // Payment requests are unavailable once the advance date has passed.
  await page.clock.setFixedTime(new Date("2027-05-01T12:00:00Z"));
  await page.addInitScript((seed) => {
    if (window !== window.top) return;
    const key = "what-if.demo.v1";
    if (!localStorage.getItem(key)) localStorage.setItem(key, seed);
  }, editorScenario());
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const card = page.locator('[data-slot="counteroffer"]');
  const offer = page.getByRole("textbox", {
    name: "Client offer",
    exact: true,
  });
  const verdict = page.locator(".verdict");
  const draft = page.locator(".draft");

  await button("Adjust purchase budget").click();
  await offer.fill("12000");
  await offer.press("Enter");
  await expect(card).toContainText("₹22,000");
  await button("Use ₹22,000").click();
  await expect(page.locator(".final")).toContainText("₹63,000");
  await expect(verdict).toContainText("₹15,000");
  await expect(draft).toContainText("₹12,000 by May 9, 2027");
  await expect(draft).toContainText("₹48,000 on May 18, 2027");
  await expect(draft).not.toContainText(
    /rent|reserve|balance|editing fee|equipment|purchase|₹(?:15|22|25|30|50|63),000/i,
  );
  const terms = await draft.innerText();
  await page.reload();
  await expect(offer).toHaveValue("12000");
  await expect(draft).toHaveText(terms);
  await expect(verdict).toContainText("₹15,000");
  await page.screenshot({
    path: "test-results/counter-inr.png",
    animations: "disabled",
  });
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect
    .soft(
      violations
        .filter((v) => v.impact === "critical" || v.impact === "serious")
        .map(({ id, nodes }) => [id, nodes.map((node) => node.html)]),
    )
    .toEqual([]);
  await button("Try ₹0.01 more").click();
  await expect(verdict).toContainText("₹14,999.99");
  await expect(page.locator(".final")).toContainText("₹62,999.99");
  await expect(draft).toBeHidden();
  expect(generations).toEqual([]);
  expect(errors).toEqual([]);
});
