import { afterEach, expect, test, vi } from "vitest";
import {
  connectPhone,
  disconnectPhone,
  getPhone,
  installLink,
  offerLink,
  parseInvitation,
  type LinkPlugin,
} from "../src/lib/companion";
import { initial, parseStore, serializeStore } from "../src/lib/tools";
import {
  createWorkspace,
  selectWorkspace,
  workspaceId,
  workspaceName,
} from "../src/lib/workspaces";
import { generate } from "../src/lib/generate";
import { post } from "../src/lib/transport";
import { layout } from "../src/lib/layout-language";

const invitation =
  "whatif://pair#host=192.168.4.12:51234&pin=" +
  "1".repeat(64) +
  "&token=" +
  "2".repeat(64);
const sessionToken = "3".repeat(64);
type Call = Parameters<LinkPlugin["request"]>[0];
const selection = { provider: "codex", model: "gpt-6.3-astra" };
afterEach(() => {
  disconnectPhone();
  vi.useRealTimers();
});

test("only an exact private address with a one-time fragment can be paired", () => {
  for (const address of [
    "127.0.0.1:3123",
    "192.168.3.3:80",
    "10.0.0.1:65536",
    "8.8.8.8:9999",
    "172.32.0.1:4567",
    "192.168.300.0:4000",
    "localhost:2345",
    "10.0.0.1:5000@private.site",
    "192.168.00.5:3000",
  ]) {
    expect(
      parseInvitation(invitation.replace("192.168.4.12:51234", address)),
    ).toBeNull();
  }
  for (const invalid of [
    invitation.replace("#", "?"),
    invitation + "&host=10.0.0.1:4000",
    invitation.slice(0, -1),
    invitation.replace("pair#", "pair/#"),
    invitation.replace("pin=", "pin=x"),
  ])
    expect(parseInvitation(invalid)).toBeNull();
  expect(parseInvitation(invitation.replace(":51234", "%3A51234"))?.host).toBe(
    "192.168.4.12:51234",
  );
});

function fixture(
  seed = initial(),
  grant: Awaited<ReturnType<LinkPlugin["request"]>> = {
    status: 200,
    text: JSON.stringify({ token: sessionToken, protocol: 5 }),
  },
) {
  const calls: Call[] = [];
  let store = serializeStore(seed),
    revision = 4,
    authorized = true;
  let send: (event: { id: string; bytes: string }) => void = () => {};
  const plugin: LinkPlugin = {
    cancel: async () => {},
    addListener: async (_, callback) => {
      send = callback;
      return { remove: async () => {} };
    },
    request: async (data) => {
      calls.push(data);
      if (!authorized) return { status: 401 };
      const input = JSON.parse(data.body);
      if (data.action === "pair") return grant;
      if (data.token !== sessionToken) return { status: 403 };
      if (data.action === "sync")
        return input.revision === revision
          ? { status: 204 }
          : {
              status: 200,
              text: JSON.stringify({ store, selection, revision }),
            };
      if (data.action === "write") {
        if (input.revision !== revision) return { status: 409 };
        store = input.store;
        return { status: 200, text: JSON.stringify({ revision: ++revision }) };
      }
      if (data.action === "generate") {
        const raw = Buffer.from(
          "data: " +
            JSON.stringify({
              choices: [{ delta: { content: layout("purchase") } }],
            }) +
            "\n\ndata: [DONE]\n\n",
        );
        for (let i = 0; i < raw.length; i += 5)
          send({
            id: data.id,
            bytes: raw.subarray(i, i + 5).toString("base64"),
          });
      }
      return { status: 200, text: "{}" };
    },
  };
  installLink(plugin);
  return {
    calls,
    revision: () => revision,
    book: () => JSON.parse(store),
    change: () => {
      revision++;
      store = serializeStore({ ...initial(), current: "Household" });
    },
    revoke: () => {
      authorized = false;
    },
  };
}

test("an invitation alone makes no request and a paired prompt uses the desktop model with streamed validation", async () => {
  const host = fixture();
  offerLink(invitation);
  expect(host.calls).toHaveLength(0);
  const join = connectPhone(getPhone().ticket!);
  expect(getPhone().code).toMatch(/^\d{6}$/);
  await join;
  const session = getPhone().session!;
  expect(session.current.providers).toMatchObject({
    active: selection,
    platform: "linked",
    keys: {},
  });
  expect(host.calls[0].token).toBe("2".repeat(64));
  expect(JSON.parse(host.calls[0].body).protocol).toBe(5);
  expect(host.calls[1].token).toBe(sessionToken);
  const decision = session.current.store.Studio.tools[0];
  const result = await generate(
    decision,
    "Show the cash timeline",
    new AbortController().signal,
    session.current.providers.active,
  );
  expect(result).toBe(layout("purchase"));
  expect(JSON.parse(host.calls.at(-1)!.body).selection).toEqual(selection);
  expect((await post("/api/providers", {})).status).toBe(403);
  expect(host.calls.map((c) => c.action)).toEqual(["pair", "sync", "generate"]);
  const body = JSON.stringify({
    agent: true,
    selection,
    question: "What did I spend?",
    personal: true,
    today: "2027-03-11",
    history: [],
  });
  await (await post("/api/agent", { body })).text();
  expect(host.calls.at(-1)).toMatchObject({ action: "generate", body });
  disconnectPhone();
  expect(getPhone().session).toBeUndefined();
  expect(host.calls.at(-1)?.action).toBe("disconnect");
});

test("invoice limits and basket items survive desktop sync and an unrelated phone edit", async () => {
  vi.useFakeTimers();
  const seed = initial();
  const limit = { paymentId: "project", currency: "USD", amount: 50000n };
  const basket = [{ name: "Tripod", date: "2027-04-20", amount: 32500n }];
  seed.Personal.tools[0].plan.basket = basket;
  seed.Personal.ledger.transactions.push({
    id: limit.paymentId,
    date: "2027-04-19",
    amount: 240000n,
    currency: limit.currency,
    label: "Project invoice",
    kind: "invoice",
    status: "planned",
    source: "project.csv",
  });
  seed.Personal.tools[0].plan.personal = {
    paymentId: limit.paymentId,
    limits: [limit],
  };
  const host = fixture(seed);
  await connectPhone(parseInvitation(invitation)!);
  const session = getPhone().session!;
  const { store } = session.current;
  expect(store.Personal.tools[0].plan.personal?.limits).toEqual([limit]);
  session.subscribe(vi.fn());
  session.edit({ ...store, current: "Household" });
  await vi.advanceTimersByTimeAsync(100);
  expect(host.revision()).toBe(5);
  const saved = parseStore(JSON.stringify(host.book()));
  expect(saved.current).toBe("Household");
  expect(saved.Personal.tools[0].plan.personal?.limits).toEqual([limit]);
  expect(saved.Personal.tools[0].plan.basket).toEqual(basket);
});

test("switching workspaces from a phone preserves inactive account groups on desktop", async () => {
  vi.useFakeTimers();
  const home = createWorkspace(initial(), {
    name: "Home",
    currency: "INR",
    opening: 140000n,
    reserve: 10000n,
  })!;
  const work = createWorkspace(home, {
    name: "Work",
    currency: "EUR",
    opening: 60000n,
    reserve: 0n,
  })!;
  const host = fixture(work);
  await connectPhone(parseInvitation(invitation)!);
  const session = getPhone().session!;
  session.subscribe(vi.fn());
  expect(workspaceName(session.current.store)).toBe("Work");
  session.edit(selectWorkspace(session.current.store, workspaceId(home)));
  await vi.advanceTimersByTimeAsync(100);
  const result = parseStore(JSON.stringify(host.book()));
  expect(workspaceName(result)).toBe("Home");
  expect(result.Personal.ledger).toEqual(home.Personal.ledger);
  expect(selectWorkspace(result, workspaceId(work)).Personal.ledger).toEqual(
    work.Personal.ledger,
  );
  expect(selectWorkspace(result, "Personal").Personal).toEqual(
    initial().Personal,
  );
});

test("a legacy desktop cannot sync or receive an edit, even if it grants a token", async () => {
  for (const grant of [
    { status: 400 },
    { status: 200, text: JSON.stringify({ token: sessionToken }) },
    { status: 200, text: JSON.stringify({ token: sessionToken, protocol: 1 }) },
    { status: 200, text: JSON.stringify({ token: sessionToken, protocol: 2 }) },
    { status: 200, text: JSON.stringify({ token: sessionToken, protocol: 3 }) },
    { status: 200, text: JSON.stringify({ token: sessionToken, protocol: 4 }) },
  ]) {
    const host = fixture(initial(), grant);
    await connectPhone(parseInvitation(invitation)!);
    expect(getPhone().session).toBeUndefined();
    expect(getPhone().message).toMatch(/Update Daykeel on both devices/);
    expect(host.calls.map((call) => call.action)).toEqual(
      grant.status === 200 ? ["pair", "disconnect"] : ["pair"],
    );
  }
});

test("phone writes coalesce, desktop changes win stale writes, and revocation drops the in-memory session", async () => {
  vi.useFakeTimers();
  const host = fixture();
  await connectPhone(parseInvitation(invitation)!);
  const session = getPhone().session!;
  const onChange = vi.fn();
  session.subscribe(onChange);
  session.edit(session.current.store);
  await vi.advanceTimersByTimeAsync(1300);
  expect(host.revision()).toBe(4);
  session.edit({ ...initial(), current: "Household" });
  session.edit({ ...initial(), current: "Personal" });
  await vi.advanceTimersByTimeAsync(100);
  expect(host.book().current).toBe("Personal");
  expect(host.revision()).toBe(5);
  host.change();
  session.edit(initial());
  await vi.advanceTimersByTimeAsync(100);
  expect(host.book().current).toBe("Household");
  expect(session.current.store.current).toBe("Household");
  expect(onChange.mock.calls[0][1]).toBe(true);
  await vi.advanceTimersByTimeAsync(1300);
  expect(host.revision()).toBe(6);
  host.revoke();
  await vi.advanceTimersByTimeAsync(1300);
  expect(getPhone().phase).toBe("off");
  expect(getPhone().message).toMatch(/connection lost/);
});

test("desktop edits wait for the phone editor to close without suppressing authorization checks", async () => {
  vi.useFakeTimers();
  const host = fixture();
  await connectPhone(parseInvitation(invitation)!);
  const session = getPhone().session!;
  const onChange = vi.fn();
  let editing = true;
  session.subscribe(onChange, () => editing);
  host.change();
  await vi.advanceTimersByTimeAsync(2500);
  expect(onChange).not.toHaveBeenCalled();
  expect(getPhone().deferred).toBe(true);
  expect(host.calls.filter((c) => c.action === "sync")).toHaveLength(3);
  editing = false;
  await vi.advanceTimersByTimeAsync(1300);
  expect(session.current.store.current).toBe("Household");
  expect(onChange).toHaveBeenCalledOnce();
  expect(getPhone().deferred).toBe(false);
});

test("a rejected invitation cannot replace local data or select a provider", async () => {
  const host = fixture();
  host.revoke();
  await connectPhone(parseInvitation(invitation)!);
  expect(getPhone().session).toBeUndefined();
  expect(host.calls.map((c) => c.action)).toEqual(["pair"]);
});
