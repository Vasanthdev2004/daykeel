import { test, expect, type Page } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";

const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const transcript = (p: Page) => p.locator("[data-agent-turn]");
const field = (p: Page) => p.getByLabel("Message Daykeel");
// A phone opens Ask from the tab bar, a wide screen from the header.
const start = (p: Page) =>
  p
    .locator("header, [data-mobile-tabs]")
    .getByRole("button", { name: "Ask Daykeel", exact: true })
    .filter({ visible: true })
    .click();
const snapshot = (p: Page) =>
  p.evaluate(() => localStorage.getItem("what-if.demo.v1"));
const send = async (p: Page, question: string) => {
  await field(p).fill(question);
  await button(p, "Ask").click();
};
const frame = (content: string) =>
  "data: " + JSON.stringify({ choices: [{ delta: { content } }] }) + "\n\n";
const stream = (content: string) => ({
  contentType: "text/event-stream",
  body: frame(content) + "data: [DONE]\n\n",
});
const chat = async (p: Page, question: string) => {
  const n = await transcript(p).count();
  await send(p, question);
  await expect(transcript(p)).toHaveCount(n + 1, { timeout: 95000 });
};
async function personal(p: Page) {
  await p.goto("/");
  await button(p, "Import CSV").click();
  await p
    .getByRole("dialog")
    .locator("input[type=file]")
    .setInputFiles("examples/freelancer/01-project.csv");
  await button(p, "Import 4 transactions").click();
  await start(p);
}
const reserve = "Set my reserve to $900.";
const proposal =
  '{"tools":[],"action":{"type":"reserve","amount":"900"}}\nReview the change first.';
const read =
  '{"tools":["spending"],"chart":{"dataset":"categories","kind":"donut"}}\nHere’s what makes up the spending in this plan.';

test("conversation carries context but only shares selected financial results once", async ({
  page: p,
}, info) => {
  const requests: Record<string, unknown>[] = [];
  await p.route("**/api/agent", (route) => {
    const body = route.request().postDataJSON();
    requests.push(body);
    return route.fulfill(
      stream(
        body.excerpt
          ? "Review the largest commitment first."
          : requests.length === 1
            ? read
            : '{"tools":["cashflow"]}\nHere is the projected low point.',
      ),
    );
  });
  await personal(p);
  const before = await snapshot(p);
  await chat(p, "What are the biggest costs? Show a donut.");
  await expect(transcript(p)).toContainText("Equipment");
  // Without category rules the requested category donut has one slice, so
  // the merchant donut stands in for it.
  await expect(transcript(p).locator("[data-series=merchants]")).toBeVisible();
  await expect(transcript(p).locator("[data-series=categories]")).toHaveCount(
    0,
  );
  await p.screenshot({ path: info.outputPath("chat.png") });
  await button(p, "Explain results").click();
  await p.getByRole("switch", { name: "Include detailed rows" }).click();
  const preview = await p.locator("[data-share-preview]").innerText();
  await button(p, "Send excerpt").click();
  await expect(transcript(p)).toContainText(
    "Review the largest commitment first.",
  );
  expect(requests[1].excerpt).toBe(preview);
  expect(requests[1].history).toEqual([]);
  await chat(p, "Will I run low because of those?");
  expect(JSON.stringify(requests[2])).toContain("biggest costs");
  expect(JSON.stringify(requests[2])).not.toMatch(
    /Equipment|Lease|Review the largest|2,550|1,700/,
  );
  expect(await snapshot(p)).toBe(before);
  await p.reload();
  await start(p);
  await expect(transcript(p)).toHaveCount(2);
  await button(p, "Clear conversation").click();
  await button(p, "Clear messages").click();
  await expect(transcript(p)).toHaveCount(0);
});

test("automatic explanations share only derived metrics and expire when leaving chat", async ({
  page: p,
}) => {
  const bodies: { excerpt?: string }[] = [];
  await p.route("**/api/agent", (route) => {
    const body = route.request().postDataJSON();
    bodies.push(body);
    return route.fulfill(
      stream(body.excerpt ? "Check the gap before spending." : read),
    );
  });
  await personal(p);
  await button(p, "Sharing permissions").click();
  await p.getByRole("switch", { name: "Explain totals automatically" }).click();
  await button(p, "Done").click();
  await chat(p, "Check spending");
  expect(bodies).toHaveLength(2);
  expect(bodies[1].excerpt).toContain("$2,550");
  expect(bodies[1].excerpt).not.toMatch(/Lease|Equipment|csv|invoice/i);
  await expect(transcript(p).last()).toContainText("Check the gap");
  await button(p, "Return to decision").click();
  await start(p);
  await chat(p, "Check spending again");
  expect(bodies).toHaveLength(3);
  expect(JSON.stringify(bodies[2])).not.toMatch(/2,550|Check the gap/);
});

test("one clarification completes a proposal without inventing the omitted date", async ({
  page: p,
}) => {
  let calls = 0;
  await p.route("**/api/agent", (route) =>
    route.fulfill(
      stream(
        ++calls === 1
          ? '{"tools":[],"clarify":true}\nWhen is the bill due?'
          : '{"tools":[],"continuation":true,"action":{"type":"add","kind":"bill","label":"Hosting","date":"2027-04-10","amount":"75"}}\nPlease review.',
      ),
    ),
  );
  await personal(p);
  const before = await snapshot(p);
  await chat(p, "Add a $75 bill for Hosting.");
  await expect(button(p, "Approve change")).toHaveCount(0);
  await chat(p, "On April 10, 2027");
  await expect(button(p, "Approve change")).toBeVisible();
  expect(await snapshot(p)).toEqual(before);
  await button(p, "Approve change").click();
  expect(await snapshot(p)).toContain("Hosting");
});

test("only fresh, confirmed proposals commit and undo restores the ledger", async ({
  page: p,
}) => {
  await p.route("**/api/agent", (route) => route.fulfill(stream(proposal)));
  await p.goto("/");
  await start(p);
  const before = await snapshot(p);
  await chat(p, reserve);
  expect(await snapshot(p)).toBe(before);
  await button(p, "Reject").click();
  expect(await snapshot(p)).toBe(before);
  await chat(p, reserve);
  await button(p, "Approve change").click();
  await expect(transcript(p).last()).toContainText(
    "Updated the approved reserve",
  );
  expect(await snapshot(p)).not.toBe(before);
  await button(p, "Undo").click();
  expect(await snapshot(p)).toBe(before);
  await start(p);
  await chat(p, reserve);
  await p.reload();
  await start(p);
  await expect(button(p, "Approve change")).toHaveCount(0);
  await expect(transcript(p).last()).toContainText("Proposal expired");
  await chat(p, "Set my reserve to $500.");
  await expect(button(p, "Approve change")).toHaveCount(0);
  await expect(transcript(p).last()).toContainText("Nothing changed");
});

test("incomplete, interrupted or untrusted replies cannot offer an action", async ({
  page: p,
}) => {
  let n = 0;
  await p.route("**/api/agent", async (route) => {
    n++;
    if (n === 1)
      return route.fulfill({
        contentType: "text/event-stream",
        body: frame(proposal),
      });
    if (n === 2) return route.fulfill(stream('{"tools":["transfer"]}\nSent.'));
    await new Promise((r) => setTimeout(r, 800));
    await route.fulfill(stream(proposal));
  });
  await p.goto("/");
  await start(p);
  const before = await snapshot(p);
  for (let i = 0; i < 2; i++) {
    await send(p, reserve);
    await expect(button(p, "Retry")).toBeVisible();
    await button(p, "Dismiss message").click();
  }
  await send(p, reserve);
  await button(p, "Stop generation").click();
  await expect(button(p, "Ask")).toBeVisible();
  await expect(transcript(p)).toHaveCount(0);
  expect(await snapshot(p)).toBe(before);
});

test("mobile chat offers scheduled local reviews and user-initiated FX lookups", async ({
  page: p,
}, info) => {
  let count = 0;
  await p.setViewportSize({ width: 390, height: 844 });
  await p.route("**/api/agent", (route) =>
    route.fulfill(
      stream(
        ++count === 1
          ? '{"tools":[],"review":{"topic":"audit","frequency":"weekly"}}\nCheck the proposed schedule.'
          : '{"tools":[],"rate":{"base":"EUR","quote":"USD","date":"2026-04-13"}}\nCheck the historical quote.',
      ),
    ),
  );
  let lookups = 0;
  await p.route("**/api/rates", (route) => {
    lookups++;
    return route.fulfill({
      json: {
        quotes: [
          {
            ...route.request().postDataJSON().requests[0],
            source: "Frankfurter",
            rate: "1.10",
            observed: "2026-04-13",
          },
        ],
      },
    });
  });
  await p.goto("/");
  await start(p);
  await p.screenshot({ path: info.outputPath("phone.png") });
  await chat(p, "Can you audit my transactions weekly?");
  await button(p, "Review schedule").click();
  await expect(p.getByRole("dialog")).toContainText("Weekly");
  await button(p, "Schedule review").click();
  await expect(p.getByRole("dialog")).toContainText("Scheduled");
  await button(p, "Done").click();
  await chat(p, "Check EUR to USD on April 13, 2026");
  expect(lookups).toBe(0);
  await button(p, "Look up rate").click();
  await expect(transcript(p).last()).toContainText("1 EUR = 1.10 USD");
  expect(lookups).toBe(1);
  expect(await p.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(
    390,
  );
  const { violations } = await new AxeBuilder({ page: p })
    .include("[data-finance-chat]")
    .analyze();
  expect(
    violations
      .filter((v) => ["critical", "serious"].includes(v.impact ?? ""))
      .map((v) => v.id),
  ).toEqual([]);
});

test("live Codex investigates a fictional ledger, follows up and proposes a bill", async ({
  page: p,
}, info) => {
  test.skip(
    process.env.DAYKEEL_LIVE_AGENT !== "1",
    "Opt in for four live provider requests using sample data",
  );
  test.setTimeout(320000);
  await personal(p);
  const before = await snapshot(p);
  await chat(
    p,
    "What are my largest spending items? Show a donut by category.",
  );
  await expect(transcript(p)).toContainText("Spending");
  await p.screenshot({ path: info.outputPath("live-spending.png") });
  await button(p, "Sharing permissions").click();
  await p.getByRole("switch", { name: "Explain totals automatically" }).click();
  await button(p, "Done").click();
  await chat(
    p,
    "How do those costs affect my cash flow and lowest projected balance?",
  );
  await expect(transcript(p).last()).toContainText("Lowest balance");
  await expect(transcript(p).last()).toContainText("Model interpretation");
  await p.screenshot({ path: info.outputPath("live-analysis.png") });
  await button(p, "Sharing permissions").click();
  await p.getByRole("switch", { name: "Explain totals automatically" }).click();
  await button(p, "Done").click();
  await chat(p, "Add a planned bill for $75 called Hosting on 2027-04-10.");
  await expect(button(p, "Approve change")).toBeVisible();
  await p.screenshot({ path: info.outputPath("live-bill.png") });
  expect(await snapshot(p)).toBe(before);
  await button(p, "Approve change").click();
  expect(await snapshot(p)).toContain("Hosting");
});
