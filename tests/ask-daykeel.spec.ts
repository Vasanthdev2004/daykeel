import { test, expect, type Page } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";

const frame = (content: string) =>
  "data: " + JSON.stringify({ choices: [{ delta: { content } }] }) + "\n\n";
const stream = (content: string) => ({
  contentType: "text/event-stream",
  body: frame(content) + "data: [DONE]\n\n",
});
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const header = (p: Page) => p.locator("header");
const turns = (p: Page) => p.locator("[data-agent-turn]");
const snapshot = (p: Page) =>
  p.evaluate(() => localStorage.getItem("what-if.demo.v1"));
const stored = (p: Page) =>
  p.evaluate(() => JSON.parse(localStorage.getItem("what-if.demo.v1")!));
const question =
  "Where is my money going this month, and when do I run lowest?";
const reply = (tools: string) =>
  stream(
    '{"tools":' + tools + "}\nCheck the low point, then the largest costs.",
  );
async function command(p: Page, name: string) {
  await expect(p.locator("article.finance")).toBeVisible();
  await p.keyboard.press("Control+k");
  const input = p.getByLabel("Search commands");
  await input.fill(name);
  await input.press("Enter");
}
// A phone opens Ask from the tab bar, a wide screen from the header.
async function open(p: Page) {
  await p
    .locator("header, [data-mobile-tabs]")
    .getByRole("button", { name: "Ask Daykeel", exact: true })
    .filter({ visible: true })
    .click();
}
async function ask(p: Page, q: string) {
  const n = await turns(p).count();
  await p.getByLabel("Message Daykeel").fill(q);
  await button(p, "Ask").click();
  await expect(turns(p)).toHaveCount(n + 1);
}
const layout = `root = Decision([verdict, board])
verdict = VerdictBanner("purchase")
board = Dashboard([totals])
totals = Row([a, b])
a = Metric("closing")
b = Metric("lowest")`;
type Stored = {
  id: string;
  name: string;
  question: string;
  generated: boolean;
  lastPrompt?: string;
  code: string;
  plan: { invoice: number };
};
const decision = async (p: Page, id?: string) => {
  const studio = (await stored(p)).Studio;
  return studio.tools.find(
    (d: Stored) => d.id === (id ?? studio.active),
  ) as Stored;
};

test("Ask Daykeel names the assistant everywhere without calling it a chat", async ({
  page: p,
}) => {
  await p.goto("/");
  const toggle = header(p).getByRole("button", {
    name: "Ask Daykeel",
    exact: true,
  });
  await expect(toggle).toHaveText("Ask");
  await expect(
    p.locator("[data-sidebar]").getByRole("button", { name: "Ask Daykeel" }),
  ).toBeVisible();
  await command(p, "Ask Daykeel");
  const view = p.locator("[data-finance-chat]");
  await expect(view).toContainText("Studio sample · Ask Daykeel");
  await expect(
    header(p).getByRole("button", { name: "Return to decision" }),
  ).toHaveText("Plan");
  await expect(p.getByLabel("Message Daykeel")).toBeVisible();
  const footer = p.getByText("Sends question + recent turns", { exact: true });
  await expect(footer).toBeVisible();
  expect(await view.innerText()).not.toMatch(/\bchats?\b/i);
  await button(p, "Sharing permissions").click();
  const dialog = p.getByRole("dialog");
  await expect(dialog).toContainText("Sharing permissions");
  expect(await dialog.innerText()).not.toMatch(/\bchats?\b/i);
  await button(p, "Done").click();
  await button(p, "Return to decision").click();
  await button(p, "Settings").first().click();
  const settings = p.getByRole("dialog", { name: "Settings", exact: true });
  await settings.getByRole("button", { name: "Data and privacy" }).click();
  await expect(settings).toContainText("Ask Daykeel");
  await expect(settings).not.toContainText("Finance chat");
});

test("extra spending on March 12 keeps the camera and rent in the active forecast", async ({
  page: p,
}) => {
  const sent: string[] = [];
  await p.route("**/api/agent", (route) => {
    sent.push(route.request().postData() ?? "");
    return route.fulfill(
      stream(
        '{"tools":["budget"],"month":"2027-03"}\nCheck the purchase budget.',
      ),
    );
  });
  await p.goto("/");
  await command(p, "Late payment");
  const before = await snapshot(p);
  await open(p);
  const answer = turns(p).last();
  for (const question of [
    "How many extra USD can I spend on March 12?",
    "How much extra USD can I spend on March 12?",
    "How much extra could I spend on March 12?",
  ]) {
    await ask(p, question);
    await expect(answer).toContainText("$0 extra on Mar 12, 2027");
    await expect(answer).toContainText("−$300");
    await expect(answer).toContainText("$1,100 below");
    await expect(answer).not.toContainText("¥15,000");
    await expect(answer).not.toContainText("2027-03-08");
    await expect(answer.locator("[data-what-if]")).toHaveCount(0);
  }
  await expect.poll(() => snapshot(p)).toBe(before);
  await p.reload();
  await open(p);
  await expect(answer).toContainText("$0 extra on Mar 12, 2027");
  await expect(answer.locator("[data-stale-answer]")).toHaveCount(0);
  await ask(p, "What about March 20?");
  await expect(answer).toContainText("$2,200 extra on Mar 20, 2027");
  await ask(p, "How much can I spend on March 10 or March 12?");
  await expect(answer).toContainText("Which single date");
  await ask(p, "March 12");
  await expect(answer).toContainText("$0 extra on Mar 12, 2027");
  expect(sent).toHaveLength(0);
  await ask(p, "What is my camera budget?");
  await expect(answer).toContainText("¥15,000");
  expect(sent).toHaveLength(1);
  expect(sent[0]).not.toMatch(/\$1,100|\$2,200|−\$300/);
  await button(p, "Return to decision").click();
  await p.getByRole("slider", { name: "Invoice date" }).press("Home");
  await open(p);
  const first = turns(p).first();
  await first.getByRole("button", { name: "Update results" }).click();
  await expect(first).toContainText("$2,200 extra on Mar 12, 2027");
  await expect(first.locator("[data-stale-answer]")).toHaveCount(0);
  expect(sent).toHaveLength(1);
});

test("answers draw a local chart per tool, link rows to their day and keep older charts on demand", async ({
  page: p,
}, info) => {
  const bodies: string[] = [];
  await p.route("**/api/agent", (route) => {
    bodies.push(route.request().postData() ?? "");
    return route.fulfill(
      bodies.length === 1
        ? reply('["spending","cashflow"]')
        : reply('["subscriptions"]'),
    );
  });
  await p.goto("/");
  await command(p, "Late payment");
  await open(p);
  await ask(p, question);
  const latest = turns(p).last();
  await expect(latest.locator("[data-answer-caption]")).toHaveText(
    "Check the low point, then the largest costs.",
  );
  // No chart was requested. Both come from the tools that ran.
  await expect(latest.locator("[data-series=categories]")).toBeVisible();
  await expect(latest.locator("[data-series=balances]")).toBeVisible();
  await p.screenshot({ path: info.outputPath("answer.png") });
  const low = latest
    .locator("button[data-fact-target=day]")
    .filter({ hasText: "Lowest balance" });
  await expect(low).toContainText("2027-03-12");
  await low.click();
  await expect(
    p.getByRole("heading", { name: "March 12 calculation" }),
  ).toBeVisible();
  await ask(p, "Which renewals are coming up?");
  // Targets, charts and results stay local, including in the history that
  // goes with the next question.
  expect(bodies).toHaveLength(2);
  const { history } = JSON.parse(bodies[1]);
  expect(history).toEqual([
    {
      question,
      reply: "Check the low point, then the largest costs.",
      tools: ["spending", "cashflow"],
    },
  ]);
  expect(bodies.join()).not.toMatch(
    /target|Lowest balance|Rent|2027-03-12|"day"|data-series|categories/,
  );
  await expect(turns(p).first().locator("[data-series]")).toHaveCount(0);
  // This sample has no renewals, so the balance line stands in for an
  // empty renewals chart, and there is nothing to explain.
  const renewals = turns(p).last();
  await expect(renewals).toContainText(
    "No scheduled or recurring subscription charges found",
  );
  await expect(renewals.locator("[data-series=renewals]")).toHaveCount(0);
  await expect(renewals.locator("[data-series=balances]")).toBeVisible();
  await expect(
    renewals.getByRole("button", { name: "Explain results" }),
  ).toHaveCount(0);
  await turns(p).first().getByRole("button", { name: "Show charts" }).click();
  await expect(
    turns(p).first().locator("[data-series=balances]"),
  ).toBeVisible();
});

test("a next step proposes a simulation and nothing changes until it is approved", async ({
  page: p,
}) => {
  let calls = 0;
  await p.route("**/api/agent", (route) => {
    calls++;
    return route.fulfill(reply('["cashflow"]'));
  });
  await p.goto("/");
  await command(p, "Late payment");
  await open(p);
  await ask(p, question);
  const before = await snapshot(p);
  const steps = p.getByRole("group", { name: "Next steps" });
  await expect(steps.getByRole("button")).toHaveText([
    "Buy on Mar 20 instead",
    "Open as a plan",
    "Explain results",
  ]);
  await steps.getByRole("button", { name: "Buy on Mar 20 instead" }).click();
  const card = turns(p).last();
  await expect(card).toContainText("Test purchase budget");
  await expect(card).toContainText("¥180,000 on 2027-03-20");
  expect(await snapshot(p)).toBe(before);
  await button(p, "Reject").click();
  await expect(card).toContainText("Rejected. No change made.");
  expect(await snapshot(p)).toBe(before);
  await steps.getByRole("button", { name: "Buy on Mar 20 instead" }).click();
  await button(p, "Approve change").click();
  await expect(card).toContainText("Applied the approved simulation");
  const late = (await stored(p)).Studio.tools.find(
    (d: { id: string }) => d.id === "timing",
  );
  expect(late.plan.purchase).toBe(20);
  // The answer is now a snapshot of the old plan, so it offers no more changes.
  await expect(steps.getByRole("button", { name: /Buy on/ })).toHaveCount(0);
  // Its charts already draw the new plan. The cards say they are older and
  // update with a local read, not a model call.
  const banner = card.locator("[data-stale-answer]");
  await expect(banner).toContainText("The plan changed after this answer");
  await expect(card).toContainText(
    "The balance first falls below reserve on 2027-03-12",
  );
  await banner.getByRole("button", { name: "Update results" }).click();
  await expect(banner).toHaveCount(0);
  await expect(card).toContainText("The reserve holds with");
  await expect(card).not.toContainText("falls below reserve");
  expect(calls).toBe(1);
});

test("a late-payment test previews its result without an approve button and can open as a copy", async ({
  page: p,
}) => {
  await p.route("**/api/agent", (route) => route.fulfill(reply('["income"]')));
  await p.goto("/");
  await open(p);
  await ask(p, "Which payments make up my income?");
  const steps = p.getByRole("group", { name: "Next steps" });
  const name = "If Client invoice lands Mar 19";
  await expect(steps.getByRole("button")).toHaveText([
    name,
    "Open as a plan",
    "Explain results",
  ]);
  const before = await snapshot(p);
  await steps.getByRole("button", { name }).click();
  const card = turns(p).last();
  await expect(card).toContainText("Stress test");
  await expect(card).toContainText("Client invoice · 2027-03-05 → 2027-03-19");
  await expect(card).toContainText("Preview only. Your plan stays as it is.");
  await expect(button(p, "Approve change")).toHaveCount(0);
  await button(p, "Keep current plan").click();
  await expect(card).not.toContainText("Stress test");
  await expect(card).not.toContainText("Rejected");
  expect(await snapshot(p)).toBe(before);
  await steps.getByRole("button", { name }).click();
  await button(p, "Try in a copy").click();
  await expect(button(p, "Return to decision")).toHaveCount(0);
  const copy = await decision(p);
  expect(copy).toMatchObject({ id: "copy-1", name, plan: { invoice: 19 } });
  expect((await decision(p, "purchase")).plan.invoice).toBe(5);
  await expect(header(p)).toContainText(name);
});

test("a conversation reply ends with things to check and the plan tiles open their day", async ({
  page: p,
}) => {
  const bodies: { question: string }[] = [];
  await p.route("**/api/agent", (route) => {
    bodies.push(route.request().postDataJSON());
    return route.fulfill(
      bodies.length === 1
        ? stream(
            '{"tools":[]}\nHi! I can check balances, spending and renewals.',
          )
        : reply('["cashflow"]'),
    );
  });
  await p.goto("/");
  await open(p);
  await p
    .getByRole("button", { name: /^Show the day for Lowest balance/ })
    .click();
  await expect(
    p.getByRole("heading", { name: "March 1 calculation" }),
  ).toBeVisible();
  await ask(p, "hey! what can you do?");
  const things = turns(p)
    .last()
    .getByRole("group", { name: "Things to check" });
  await expect(things.getByRole("button")).toHaveText([
    "Lowest point",
    "Where money goes",
    "Renewals",
    "Room to spend",
  ]);
  await things.getByRole("button", { name: "Lowest point" }).click();
  await expect(turns(p)).toHaveCount(2);
  expect(bodies.map((body) => body.question)).toEqual([
    "hey! what can you do?",
    "When does my balance get lowest?",
  ]);
  await expect(p.getByRole("group", { name: "Things to check" })).toHaveCount(
    0,
  );
  await expect(turns(p).last().locator("[data-series=balances]")).toBeVisible();
});

test("an empty month widens locally and a recorded transaction opens in the Personal editor", async ({
  page: p,
}) => {
  let calls = 0;
  await p.route("**/api/agent", (route) => {
    calls++;
    return route.fulfill(reply('["spending","cashflow"],"month":"2026-12"'));
  });
  await p.goto("/");
  await button(p, "Import CSV").click();
  await p
    .getByRole("dialog")
    .locator("input[type=file]")
    .setInputFiles("examples/freelancer/01-project.csv");
  await button(p, "Import 4 transactions").click();
  await open(p);
  await ask(p, question);
  await expect(
    turns(p).last().locator("[data-series=merchants]"),
  ).toBeVisible();
  await expect(turns(p).last()).toContainText(
    "There are no entries in this plan for 2026-12.",
  );
  await expect(turns(p).last().locator("[data-fact-target]")).toHaveCount(0);
  await expect(button(p, "Explain results")).toHaveCount(0);
  await button(p, "Include all months").click();
  await expect(button(p, "Include all months")).toHaveCount(0);
  await expect(button(p, "Explain results")).toBeVisible();
  // The widened answer stays current. It isn't marked as changed.
  await expect(turns(p).last().locator("[data-stale-answer]")).toHaveCount(0);
  expect(calls).toBe(1);
  const lease = turns(p)
    .last()
    .locator("button[data-fact-target=transaction]")
    .filter({ hasText: "Lease" })
    .first();
  await lease.click();
  const dialog = p.getByRole("dialog");
  await expect(dialog).toContainText("Edit transaction");
  await expect(dialog.getByLabel("Description")).toHaveValue("Lease");
});

test("Open as a plan creates a decision for the question and asks for a layout", async ({
  page: p,
}) => {
  const layouts: { question: string }[] = [];
  await p.route("**/api/agent", (route) =>
    route.fulfill(reply('["spending","cashflow"]')),
  );
  await p.route("**/api/generate", (route) => {
    layouts.push(route.request().postDataJSON());
    return route.fulfill(stream(layout));
  });
  await p.goto("/");
  await open(p);
  await ask(p, question);
  expect(layouts).toHaveLength(0);
  await button(p, "Open as a plan").click();
  await expect(p.locator("article.finance")).toHaveAttribute(
    "data-layout-phase",
    "ready",
  );
  await expect(p.locator("[data-slot=dashboard]")).toBeVisible();
  await expect(button(p, "Return to decision")).toHaveCount(0);
  expect(layouts.map((body) => body.question)).toEqual([question]);
  const studio = (await stored(p)).Studio;
  const decision = studio.tools.find(
    (d: { question: string }) => d.question === question,
  );
  expect(decision).toMatchObject({
    id: studio.active,
    name: "Where is my money going this month, and…",
    lastPrompt: question,
    generated: true,
  });
  await expect(header(p)).toContainText(decision.name);
  // Asking again from the new decision reopens it instead of copying it.
  await open(p);
  await ask(p, question);
  await button(p, "Open as a plan").click();
  await expect(button(p, "Return to decision")).toHaveCount(0);
  await expect(p.locator("[data-slot=dashboard]")).toBeVisible();
  const again = (await stored(p)).Studio;
  expect(again.tools).toHaveLength(studio.tools.length);
  expect(again.active).toBe(decision.id);
  expect(layouts).toHaveLength(1);
});

test("Open as a plan copies the decision the answer came from and leaves the user's own decisions alone", async ({
  page: p,
}) => {
  let layouts = 0;
  await p.route("**/api/agent", (route) =>
    route.fulfill(reply('["spending","cashflow"]')),
  );
  await p.route("**/api/generate", (route) => {
    layouts++;
    return route.fulfill(stream(layout));
  });
  await p.goto("/");
  await expect(p.locator("article.finance")).toBeVisible();
  // A decision the user made earlier with the same question.
  await p.evaluate((q) => {
    const key = "what-if.demo.v1";
    const s = JSON.parse(localStorage.getItem(key)!);
    const late = s.Studio.tools.find((d: Stored) => d.id === "timing");
    s.Studio.tools.push({ ...late, id: "copy-1", name: "Mine", question: q });
    s.Studio.counter = 1;
    localStorage.setItem(key, JSON.stringify(s));
  }, question);
  await p.reload();
  const mine = await decision(p, "copy-1");
  expect(mine.question).toBe(question);
  await open(p);
  await ask(p, question);
  await button(p, "Open as a plan").click();
  await expect(p.locator("[data-slot=dashboard]")).toBeVisible();
  await expect.poll(async () => (await decision(p)).id).toBe("copy-2");
  expect(await decision(p)).toMatchObject({
    lastPrompt: question,
    plan: { invoice: 5 },
  });
  expect(await decision(p, "copy-1")).toEqual(mine);
  // The same question on another decision copies that one, with its own
  // payment date, instead of reopening the first copy.
  await command(p, "Late payment");
  await open(p);
  await ask(p, question);
  await expect(turns(p).last()).toContainText("2027-03-12 · Rent");
  await button(p, "Open as a plan").click();
  await expect.poll(async () => (await decision(p)).id).toBe("copy-3");
  await expect(p.locator("[data-slot=dashboard]")).toBeVisible();
  expect(await decision(p)).toMatchObject({
    lastPrompt: question,
    plan: { invoice: 19 },
  });
  expect(await decision(p, "copy-1")).toEqual(mine);
  expect(layouts).toBe(2);
});

test("a plan opened from an answer stays in Plan when the layout model hands the question back", async ({
  page: p,
}) => {
  const asked: string[] = [];
  let layouts = 0;
  await p.route("**/api/agent", (route) => {
    asked.push(route.request().postDataJSON().question);
    return route.fulfill(reply('["cashflow"]'));
  });
  await p.route("**/api/generate", (route) => {
    layouts++;
    return route.fulfill(stream("CHAT"));
  });
  await p.goto("/");
  await open(p);
  await ask(p, question);
  await button(p, "Open as a plan").click();
  await expect(
    p.getByText("There’s no plan layout for this question.", { exact: false }),
  ).toBeVisible();
  await expect(button(p, "Return to decision")).toHaveCount(0);
  expect((await decision(p)).id).toBe("copy-1");
  expect(asked).toEqual([question]);
  expect(layouts).toBe(1);
  // From that copy, the same question reopens it without asking again.
  await open(p);
  await ask(p, question);
  await button(p, "Open as a plan").click();
  await expect(button(p, "Return to decision")).toHaveCount(0);
  expect((await decision(p)).id).toBe("copy-1");
  expect((await stored(p)).Studio.tools).toHaveLength(4);
  expect(asked).toEqual([question, question]);
  expect(layouts).toBe(1);
});

test("next steps and linked rows stay accessible on a phone", async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 390, height: 844 });
  await p.route("**/api/agent", (route) =>
    route.fulfill(reply('["cashflow","spending"]')),
  );
  await p.goto("/");
  await open(p);
  const input = p.getByLabel("Message Daykeel");
  await expect(input).toHaveAttribute("placeholder", "Ask anything…");
  await ask(p, question);
  await expect(p.getByRole("group", { name: "Next steps" })).toBeVisible();
  // The title keeps the assistant's name on a phone.
  const title = p.locator("[data-work-header]").getByRole("heading");
  await expect(title).toHaveText("Ask Daykeel");
  await expect(p.locator("[data-finance-chat]")).toContainText("Studio sample");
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

test("a what-if dial redraws the answer locally and its position opens the same approval card", async ({
  page: p,
}) => {
  let calls = 0;
  await p.route("**/api/agent", (route) => {
    calls++;
    return route.fulfill(reply('["cashflow"]'));
  });
  await p.goto("/");
  await command(p, "Late payment");
  await open(p);
  await ask(p, question);
  const before = await snapshot(p);
  const dial = turns(p).last().locator("[data-what-if]");
  const value = dial.locator("[data-what-if-value]");
  const verdict = dial.locator("[data-what-if-verdict]");
  // It opens on the plan as it stands, which is short of the reserve.
  await expect(value).toHaveText("Buy on Mar 8");
  await expect(verdict).toContainText("short of the reserve");
  await expect(
    dial.getByRole("button", { name: "Your plan now" }),
  ).toBeDisabled();
  // Twelve days later with the keyboard: the reserve holds.
  await dial.getByRole("slider", { name: "Purchase day" }).focus();
  for (let i = 0; i < 12; i++) await p.keyboard.press("ArrowRight");
  await expect(value).toHaveText("Buy on Mar 20");
  await expect(verdict).toHaveText("Keeps the $800 reserve");
  await expect(dial).toContainText("$900");
  // Moving the dial changed nothing and asked no model.
  expect(await snapshot(p)).toBe(before);
  expect(calls).toBe(1);
  // Each dial keeps its own position.
  await dial.getByRole("button", { name: "Purchase amount" }).click();
  await expect(value).toHaveText("Spend ¥180,000");
  await dial.getByRole("button", { name: "Purchase day" }).click();
  await expect(value).toHaveText("Buy on Mar 20");
  // The position opens the approval card a typed request would open.
  await dial.getByRole("button", { name: "Review this change" }).click();
  const card = turns(p).last();
  await expect(card).toContainText("Test purchase budget");
  await expect(card).toContainText("¥180,000 on 2027-03-20");
  expect(await snapshot(p)).toBe(before);
  await button(p, "Approve change").click();
  await expect(card).toContainText("Applied the approved simulation");
  const late = (await stored(p)).Studio.tools.find(
    (d: { id: string }) => d.id === "timing",
  );
  expect(late.plan.purchase).toBe(20);
  // The answer is now a snapshot of the old plan: its dial goes with it.
  await expect(card.locator("[data-what-if]")).toHaveCount(0);
  expect(calls).toBe(1);
});
