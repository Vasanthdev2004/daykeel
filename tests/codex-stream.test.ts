import { expect, test } from "vitest";
import { layout } from "../src/lib/layout-language";
import { codexTurn } from "../src/server/codex-stream";
import { streamLayout } from "../src/server/layout-stream";

const scope = { threadId: "studio", turnId: "turn-1" };
const answer = { id: "answer", type: "agentMessage", phase: "final_answer" };
const delta = "item/agentMessage/delta";
const end = {
  threadId: scope.threadId,
  turn: { id: scope.turnId, status: "completed" },
};

function openTurn() {
  const chunks: string[] = [];
  const turn = codexTurn(scope.threadId, (chunk) => chunks.push(chunk));
  turn.start(scope.turnId);
  return { ...turn, chunks };
}

test("interrupt waits for the active turn and always identifies its owning thread", () => {
  const turn = codexTurn(scope.threadId, () => {});
  expect(turn.interrupt()).toBeNull();
  const started = {
    threadId: scope.threadId,
    turn: { id: scope.turnId, status: "inProgress" },
  };
  turn.update("turn/started", { ...started, threadId: "other" });
  expect(turn.interrupt()).toBeNull();
  turn.update("turn/started", started);
  turn.start(scope.turnId); // The turn/start RPC reply can follow the notification.
  expect(turn.interrupt()).toEqual(scope);
  expect(() => turn.start("other")).toThrow();
  expect(turn.interrupt()).toEqual(scope);
});

test("only the active Codex answer emits text", () => {
  const { update, chunks } = openTurn();
  for (const item of [
    { id: "progress", type: "agentMessage", phase: "commentary" },
    { id: "thought", type: "reasoning" },
    { id: "tool", type: "commandExecution" },
  ]) {
    update("item/started", { ...scope, item });
    update(delta, { ...scope, itemId: item.id, delta: "private" });
    update("item/completed", { ...scope, item: { ...item, text: "private" } });
  }
  update("item/started", { ...scope, item: answer });
  const frame = { ...scope, itemId: answer.id, delta: "private" };
  update(delta, { ...frame, threadId: "other" });
  update(delta, { ...frame, turnId: "other" });
  update(delta, { ...frame, itemId: "other" });
  update("item/reasoning/textDelta", frame);
  expect(
    update("turn/completed", {
      ...end,
      turn: { id: "other", status: "completed" },
    }),
  ).toBe(false);
  expect(chunks).toEqual([]);
  update(delta, { ...frame, delta: "root" });
  expect(chunks).toEqual(["root"]);
});

test("the authoritative answer supplies only a missing suffix and ignores late deltas", () => {
  const { update, chunks } = openTurn();
  const program = layout("purchase");
  update("item/started", { ...scope, item: answer });
  update(delta, { ...scope, itemId: answer.id, delta: "root" });
  update(delta, { ...scope, itemId: answer.id, delta: " = " });
  const snapshot = { ...scope, item: { ...answer, text: program } };
  expect(update("item/completed", snapshot)).toBe(false);
  update("item/completed", snapshot);
  update(delta, { ...scope, itemId: answer.id, delta: "duplicate" });
  expect(chunks).toEqual(["root", " = ", program.slice(7)]);
  expect(update("turn/completed", end)).toBe(true);
});

test("incomplete or inconsistent answers cannot finish a Codex turn", () => {
  const { update, chunks } = openTurn();
  update("item/started", { ...scope, item: answer });
  update(delta, { ...scope, itemId: answer.id, delta: "root" });
  expect(() =>
    update("item/completed", {
      ...scope,
      item: { ...answer, text: "different" },
    }),
  ).toThrow();
  expect(() => update("turn/completed", end)).toThrow();
  expect(chunks).toEqual(["root"]);
});

test("an interrupted turn fails even after a complete answer snapshot", () => {
  const { update } = openTurn();
  update("item/completed", {
    ...scope,
    item: { ...answer, text: layout("purchase") },
  });
  expect(() =>
    update("turn/completed", {
      ...end,
      turn: { id: scope.turnId, status: "interrupted" },
    }),
  ).toThrow();
});

test("the first SSE frame is readable while the provider is still waiting", async () => {
  const program = layout("purchase");
  const boundary = program.lastIndexOf("\n");
  let finish!: () => void;
  const gate = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const response = streamLayout(
    new AbortController().signal,
    undefined,
    async (_, emit) => {
      emit(program.slice(0, boundary));
      await gate;
      emit(program.slice(boundary));
    },
  );
  const reader = response
    .body!.pipeThrough(new TextDecoderStream())
    .getReader();
  const frame = (content: string) =>
    "data: " + JSON.stringify({ choices: [{ delta: { content } }] }) + "\n\n";
  expect((await reader.read()).value).toBe(frame(program.slice(0, boundary)));
  finish();
  expect((await reader.read()).value).toBe(frame(program.slice(boundary)));
  expect((await reader.read()).value).toBe("data: [DONE]\n\n");
  expect((await reader.read()).done).toBe(true);
});

test("a valid-looking preview cannot commit if the provider later throws", async () => {
  const response = streamLayout(
    new AbortController().signal,
    undefined,
    async (_, emit) => {
      emit(layout("purchase"));
      throw Error("private provider diagnostic");
    },
  );
  const body = await response.text();
  expect(body).toContain('data: {"error":{"status":502}}');
  expect(body).not.toMatch(/private|diagnostic|DONE/);
});
