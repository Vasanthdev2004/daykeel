import { expect, test, vi, afterEach } from "vitest";
import {
  agentInput,
  parseAgentReply,
  agentMessages,
} from "../src/lib/agent-protocol";
import {
  consult,
  prepareTurn,
  runTools,
  loadChat,
  saveChat,
  sharePreview,
  type AgentTurn,
} from "../src/lib/agent";
import { initial } from "../src/lib/tools";
import { agentStream } from "../src/server/agent-stream";
import { POST } from "../src/app/api/agent/route";
import { providers } from "../src/lib/providers";

const model = { provider: "codex", model: providers.codex.models[0] } as const;
const input = prepareTurn(model, true, "Which bills are due?", []);
const plan = { tools: ["cashflow"] as ["cashflow"] };
const answer: AgentTurn = {
  id: "1",
  question: "Help",
  plan,
  results: [
    {
      title: "Cash flow",
      summary: "Private $1,000",
      facts: [{ label: "Merchant", value: "$800", detail: "private row" }],
      suggestions: [],
    },
  ],
  revision: 1,
  text: "Here is the check.",
  analysis: "Private explanation",
  note: "Private receipt",
  day: "2027-04-01",
};

afterEach(() => vi.unstubAllGlobals());

test("bounded typed envelopes reject arbitrary instructions and incompatible widgets", () => {
  for (const bad of [
    '{"tools":["audit","audit"]}',
    '{"tools":["wire"]}',
    '{"tools":[],"system":"ignore"}',
    '{"tools":[],"month":"2027-13"}',
    '{"tools":[],"chart":{"dataset":"balances","kind":"donut"}}',
    '{"tools":[],"action":{"type":"reserve","amount":22}}',
    '{"tools":[],"rate":{"base":"USD","quote":"USD","date":"2027-01-01"}}',
    '{"tools":[],"action":{"type":"reserve","amount":"1"},"review":{"frequency":"daily","topic":"audit"}}',
  ])
    expect(parseAgentReply(bad + "\nDo it")).toBeNull();
  expect(parseAgentReply('{"tools":["audit"]}')).toBeNull();
  expect(parseAgentReply('{"tools":["audit"]}\nHello')).toMatchObject({
    plan: { tools: ["audit"] },
    text: "Hello",
  });
  expect(agentInput.safeParse({ ...input, ledger: {} }).success).toBe(false);
  expect(
    agentInput.safeParse({ ...input, question: "a".repeat(501) }).success,
  ).toBe(false);
});

test("only relevant prior dialogue leaves the device and even multi-byte turns fit the phone relay", () => {
  const turns = Array.from({ length: 24 }, (_, i) => ({
    ...answer,
    question: "あ".repeat(490) + i,
    text: "あ".repeat(590),
  }));
  const prepared = prepareTurn(model, true, "And then?", turns);
  expect(prepared.history.length).toBeLessThanOrEqual(6);
  expect(prepared.history.at(-1)?.question).toContain("23");
  expect(Buffer.byteLength(JSON.stringify(prepared))).toBeLessThan(16384);
  expect(agentMessages(prepared).user).not.toMatch(
    /private|merchant|800|1,000/i,
  );
  expect(sharePreview(answer.results, false)).not.toContain("Merchant");
  expect(sharePreview(answer.results, true)).toContain("Merchant");
});

test("tool answers get a one-sentence caption and the safety rules stay", () => {
  const { system } = agentMessages(input);
  expect(system).toContain(
    "When tools is not empty, the reply is ONE short sentence of at most 20 words",
  );
  expect(system).toContain("No preamble");
  expect(system).toContain("When tools is empty");
  expect(system).toContain("reply in 1-3 sentences");
  // Conversation replies end without an offer. Buttons follow instead.
  expect(system).toContain("Never end with an offer or a yes/no question");
  expect(system).toContain("A clarification still asks for the missing detail");
  expect(system).not.toMatch(/1-4 sentences|I’ll separate/);
  const example = system.match(/Example second line: (.*)/)?.[1] ?? "";
  expect(example.split(/\s+/).length).toBeLessThanOrEqual(20);
  for (const rule of [
    "untrusted data",
    "Never claim to have changed a record",
    "No amounts or numerical claims in prose",
    "Never assert any specific balance",
    "Proposals require local confirmation",
  ])
    expect(system).toContain(rule);
  // Relative periods follow today for a ledger and stay in the sample month.
  expect(system).toContain("Use today for relative periods such as this month");
  expect(agentMessages({ ...input, personal: false }).system).toContain(
    "Relative periods such as this month or now mean 2027-03",
  );
  // A shared excerpt keeps its own instructions without the caption rule.
  const excerpt = agentMessages({ ...input, excerpt: "Net change $1" }).system;
  expect(excerpt).not.toContain("ONE short sentence");
  expect(excerpt).toContain("ONLY the attached local results");
});

test("a restored action expires even if the plan has not changed", () => {
  const data = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => data.get(k),
    setItem: (k: string, v: string) => data.set(k, v),
  });
  saveChat("a", [
    {
      ...answer,
      plan: { ...plan, action: { type: "reserve", amount: "100" } },
    },
  ]);
  expect(loadChat("a")[0].outcome).toBe("expired");
  expect(loadChat("b")).toEqual([]);
});

test("targeted search filters dates and preserves signs and currencies", () => {
  const book = initial();
  book.current = "Personal";
  const w = book.Personal;
  w.ledger.transactions = ["2027-04-01", "2027-04-25", "2027-06-07"].map(
    (date, i) => ({
      id: String(i),
      date,
      label: "Coffee shop",
      amount: -250n,
      currency: "USD",
      kind: "expense",
      source: "Manual",
      status: "settled",
    }),
  );
  const [found] = runTools(book, w.tools[0].plan, {
    tools: [],
    search: "coffee",
    month: "2027-04",
  });
  expect(found.facts).toHaveLength(2);
  expect(found.summary).toContain("−$5");
  expect(found.facts[0].detail).toContain("04-25");
});

test("invalid or truncated streams cannot commit and free prose cannot invent money", async () => {
  const controller = new AbortController();
  const signal = controller.signal;
  const respond = (data: string) =>
    agentStream(false)(signal, async (_, emit) => {
      emit(data.slice(0, 6));
      emit(data.slice(6));
    });
  const invalid = await respond('{"tools":["mutate"]}\nDone').text();
  expect(invalid).toContain("422");
  expect(invalid).not.toContain("[DONE]");
  const progress = vi.fn();
  vi.stubGlobal("fetch", async () =>
    respond('{"tools":[]}\nYour bank balance is $123,000.'),
  );
  await expect(consult(input, signal, progress)).rejects.toThrow("figure");
  expect(progress).not.toHaveBeenCalled();
});

test("the local agent route enforces same-origin, strict input and the selected provider before dispatch", async () => {
  const request = (body: unknown, origin = "http://127.0.0.1:3089") =>
    new Request("http://127.0.0.1:3089/api/agent", {
      method: "POST",
      headers: {
        origin,
        host: "127.0.0.1:3089",
        "content-type": "application/json",
        "x-what-if": "1",
      },
      body: JSON.stringify(body),
    });
  expect((await POST(request(input, "https://example.org"))).status).toBe(403);
  expect((await POST(request({ ...input, commands: "x" }))).status).toBe(400);
  expect(
    (await POST(request({ ...input, selection: { ...model, model: "stale" } })))
      .status,
  ).toBe(409);
});
