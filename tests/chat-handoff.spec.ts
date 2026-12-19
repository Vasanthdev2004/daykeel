import { test, expect, type Page } from "@playwright/test";

const frame = (content: string) =>
  "data: " + JSON.stringify({ choices: [{ delta: { content } }] }) + "\n\n";
const stream = (content: string) => ({
  contentType: "text/event-stream",
  body: frame(content) + "data: [DONE]\n\n",
});
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const composer = (p: Page) => p.getByLabel("Ask a follow-up");
const snapshot = (p: Page) =>
  p.evaluate(() => localStorage.getItem("what-if.demo.v1"));
const ready = (p: Page) =>
  expect(p.locator("article.finance")).toHaveAttribute(
    "data-layout-phase",
    "ready",
  );
const layout = `root = Decision([verdict, board])
verdict = VerdictBanner("purchase")
board = Dashboard([totals])
totals = Row([a, b])
a = Metric("closing")
b = Metric("lowest")`;

test("a greeting in Plan gets a reply in Ask Daykeel and leaves the plan unchanged", async ({
  page: p,
}) => {
  const asked: string[] = [];
  await p.route("**/api/generate", (route) => route.fulfill(stream("CHAT")));
  await p.route("**/api/agent", (route) => {
    asked.push(route.request().postDataJSON().question);
    return route.fulfill(
      stream('{"tools":[]}\nHi! What would you like to check today?'),
    );
  });
  await p.goto("/");
  await ready(p);
  const before = await snapshot(p);
  await composer(p).fill("hi");
  await button(p, "Ask").click();
  await expect(p.locator("[data-agent-turn]").last()).toContainText(
    "Hi! What would you like to check today?",
  );
  expect(asked).toEqual(["hi"]);
  await expect(p.locator("[data-finance-chat]")).toContainText(
    "Studio sample · Ask Daykeel",
  );
  await expect(p.getByLabel("Message Daykeel")).toHaveValue("");
  await button(p, "Return to decision").click();
  await ready(p);
  await expect(composer(p)).toHaveValue("");
  expect(await snapshot(p)).toBe(before);
});

test("a plan question still renders a layout instead of a reply", async ({
  page: p,
}) => {
  let agent = 0;
  await p.route("**/api/agent", (route) => {
    agent++;
    return route.abort();
  });
  await p.route("**/api/generate", (route) => route.fulfill(stream(layout)));
  await p.goto("/");
  await ready(p);
  await composer(p).fill("What if my client pays 2 weeks late?");
  await button(p, "Ask").click();
  await ready(p);
  await expect(button(p, "Return to decision")).toHaveCount(0);
  expect(agent).toBe(0);
});
