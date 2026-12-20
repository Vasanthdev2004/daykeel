const assert = require("node:assert/strict");
const { test } = require("node:test");
const { once } = require("node:events");
const { setTimeout: wait } = require("node:timers/promises");
const { connect } = require("node:tls");
const { request } = require("node:https");
const { companion, privateAddresses } = require("./companion.cjs");
const ip = "127.0.0.1";
const selection = { provider: "codex", model: "demo" };
const sample = { selection, store: '{"name":"example"}' };
const postCode = { code: "042101", protocol: 5 };
async function open(t, options = {}) {
  const host = companion({
    interfaces: () => [ip],
    aliases: ["10.0.2.2"],
    onWrite: () => {},
    onStatus: () => {},
    forward: () => {
      throw new Error("Unexpected call");
    },
    ...options,
  });
  t.after(() => host.stop());
  host.publish(sample);
  const invite = await host.start(ip);
  assert.ok(invite.expires > Date.now());
  return { host, ...(await phone(invite.link)) };
}
async function phone(link) {
  const data = new URLSearchParams(new URL(link).hash.slice(1));
  const port = +data.get("host").split(":").at(-1);
  // Inspect the pin before sending any capability. Authenticate every
  // subsequent request with this pinned self-signed certificate as its CA.
  const s = connect({ host: ip, port, rejectUnauthorized: false });
  await once(s, "secureConnect");
  const cert = s.getPeerX509Certificate();
  s.end();
  assert.equal(cert.subject, "CN=Daykeel desktop");
  assert.equal(
    cert.fingerprint256.replaceAll(":", "").toLowerCase(),
    data.get("pin"),
  );
  assert.equal(cert.checkIP(ip), ip);
  assert.equal(cert.checkIP("10.0.2.2"), "10.0.2.2");
  assert.ok(cert.verify(cert.publicKey));
  assert.ok(cert.validToDate.getTime() - Date.now() <= 24 * 60 * 60 * 1000);
  assert.equal(cert.ca, false);
  assert.ok(cert.keyUsage.includes("1.3.6.1.5.5.7.3.1"));
  function call(path, token, value = {}, headers = {}, onChunk) {
    return new Promise((resolve, reject) => {
      const req = request(
        {
          host: ip,
          port,
          method: "POST",
          path,
          agent: false,
          ca: cert.toString(),
          headers: {
            Authorization: "Bearer " + token,
            "Content-Type": "application/json",
            ...headers,
          },
        },
        (res) => {
          let text = "";
          res.setEncoding("utf8");
          res.on("data", (value) => {
            text += value;
            onChunk?.(value);
          });
          res.on("error", reject);
          res.on("end", () =>
            resolve({ status: res.statusCode, headers: res.headers, text }),
          );
        },
      );
      req.setTimeout(10000, () => req.destroy(new Error("Request timed out")));
      req.on("error", reject);
      req.end(JSON.stringify(value));
    });
  }
  const pair = () => call("/pair", data.get("token"), postCode);
  async function approve() {
    const response = await pair();
    assert.equal(response.status, 200);
    const { token, protocol } = JSON.parse(response.text);
    assert.equal(protocol, postCode.protocol);
    assert.match(token, /^[a-f0-9]{64}$/);
    assert.notEqual(token, data.get("token"));
    return token;
  }
  return { inviteToken: data.get("token"), call, pair, approve };
}
if (process.env.WHAT_IF_TEST_LINK === "1")
  test(
    "the actual desktop accepts a phone edit and screens schema failures",
    { timeout: 45000 },
    async (t) => {
      const { spawn } = require("node:child_process");
      const fs = require("node:fs");
      const path = require("node:path");
      const fixture = spawn(process.execPath, ["pairing-desktop.cjs"], {
        cwd: __dirname,
        stdio: ["ignore", "pipe", "inherit"],
        windowsHide: true,
      });
      t.after(() => {
        if (fixture.exitCode === null) fixture.kill("SIGINT");
      });
      await new Promise((resolve, reject) => {
        fixture.stdout.on("data", (chunk) => {
          if (chunk.includes("Isolated Studio desktop ready")) resolve();
        });
        fixture.on("exit", () => reject(Error("Fixture unavailable")));
      });
      const { approve, call } = await phone(
        fs.readFileSync(
          path.join(__dirname, "smoke-output/desktop-link.txt"),
          "utf8",
        ),
      );
      const token = await approve();
      await wait(1300);
      const snap = JSON.parse(
        (await call("/sync", token, { revision: -1 })).text,
      );
      const store = JSON.parse(snap.store);
      assert.equal(store.current, "Studio");
      assert.equal(
        (await call("/write", token, { revision: snap.revision, store: "{}" }))
          .status,
        409,
      );
      store.Studio.active = store.Studio.tools[1].id;
      const update = await call("/write", token, {
        revision: snap.revision,
        store: JSON.stringify(store),
      });
      assert.equal(update.status, 200);
      await wait(1600);
      const next = JSON.parse(
        (await call("/sync", token, { revision: -1 })).text,
      );
      assert.equal((await call("/disconnect", token)).status, 200);
      await once(fixture, "exit");
      assert.equal(next.revision, snap.revision + 1);
      assert.equal(JSON.parse(next.store).Studio.active, store.Studio.active);
    },
  );
test("canonical store acknowledgement and echo share one revision", async (t) => {
  const { post, host } = await approved(t, {
    onWrite: (req) => {
      host.resolveWrite(req.id, true, '{"name":"canonical"}');
      host.publish({ store: '{"name":"canonical"}', selection });
    },
  });
  assert.equal(
    (await post("/write", { revision: 0, store: '{"raw":true}' })).text,
    '{"revision":1}',
  );
  assert.equal((await post("/sync", { revision: 1 })).status, 204);
});
test("idle timer closes an abandoned pairing after a long request finishes", async (t) => {
  const { post, host } = await approved(t, {
    idleMs: 100,
    forward: async () => {
      await wait(140);
      return new Response("data: [DONE]\n\n", {
        headers: { "Content-Type": "text/event-stream" },
      });
    },
  });
  assert.equal((await post("/generate", { selection })).status, 200);
  await wait(130);
  assert.equal(host.status().state, "off");
});
async function approved(t, options = {}) {
  const c = await open(t, {
    ...options,
    onStatus: (state) => {
      if (state.state === "pending") queueMicrotask(() => c.host.approve(true));
    },
  });
  const token = await c.approve();
  return {
    ...c,
    token,
    post: (path, body, headers, onChunk) =>
      c.call(path, token, body, headers, onChunk),
  };
}

test("production binds only a selected private IPv4 interface", async () => {
  const host = companion({});
  host.publish(sample);
  for (const value of ["0.0.0.0", "127.0.0.1", "8.8.8.8", "::1"])
    await assert.rejects(host.start(value));
  assert.deepEqual(host.status(), { state: "off" });
  for (const address of privateAddresses())
    assert.match(address, /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/);
});
test("locking the vault revokes the phone and clears the cached workspace", async (t) => {
  const { host, post } = await approved(t);
  assert.equal((await post("/sync", { revision: -1 })).status, 200);
  host.publish(null);
  assert.equal(host.status().state, "off");
  await assert.rejects(post("/sync", { revision: -1 }));
  await assert.rejects(host.start(ip));
  host.publish(sample);
  assert.equal((await host.start(ip)).state, "inviting");
});
test("a legacy phone cannot obtain a session that could drop workspaces or scorecards", async (t) => {
  const { host, call, inviteToken } = await open(t);
  for (const protocol of [undefined, 1, 2, 3, 4, "5", 6]) {
    const response = await call("/pair", inviteToken, {
      code: postCode.code,
      protocol,
    });
    assert.equal(response.status, 409);
    assert.equal(response.text, "");
    assert.equal(host.status().state, "inviting");
  }
  host.approve(true);
  assert.equal(
    (await call("/sync", inviteToken, { revision: -1 })).status,
    401,
  );
  assert.equal(
    (await call("/write", inviteToken, { revision: 0, store: "{}" })).status,
    401,
  );
});
test("one-use invite waits for approval, enforces authentication and disconnects", async (t) => {
  const { host, call, pair, inviteToken } = await open(t);
  assert.equal((await call("/sync", inviteToken)).status, 401);
  assert.equal((await call("/pair", inviteToken, { code: "123" })).status, 400);
  const answer = pair();
  while (host.status().state === "inviting") await wait(2);
  assert.equal(host.status().code, postCode.code);
  assert.equal(host.status().link, undefined);
  assert.equal((await pair()).status, 401);
  host.approve(true);
  const result = await answer;
  assert.equal(result.status, 200);
  const { token } = JSON.parse(result.text);
  assert.equal(host.status().state, "connected");
  const sync = await call("/sync", token, { revision: -1 });
  assert.deepEqual(JSON.parse(sync.text), { revision: 0, ...sample });
  assert.equal((await call("/sync", token, { revision: 0 })).status, 204);
  assert.equal(
    (
      await call(
        "/sync",
        token,
        { revision: -1 },
        { Origin: "https://example.org" },
      )
    ).status,
    403,
  );
  assert.equal(
    (await call("/sync", token, { revision: -1 }, { Host: "127.0.0.1:1" }))
      .status,
    403,
  );
  assert.equal(
    (
      await call(
        "/sync",
        token,
        { revision: -1 },
        { "Content-Type": "text/plain" },
      )
    ).status,
    415,
  );
  assert.equal(
    (await call("/sync", token, { tooBig: "0".repeat(8192) })).status,
    413,
  );
  for (const path of [
    "/providers",
    "/api/providers",
    "/api/desktop",
    "/generate?x=y",
    "/shell",
  ])
    assert.equal((await call(path, token)).status, 404);
  const end = await call("/disconnect", token);
  assert.equal(end.status, 200);
  assert.equal(end.text, "{}");
  assert.equal(host.status().state, "off");
  await assert.rejects(call("/sync", token, { revision: -1 }));
});
test("an expired or denied invitation shuts down the listener", async (t) => {
  const denied = await open(t, {
    onStatus: (s) => {
      if (s.state === "pending") denied.host.approve(false);
    },
  });
  assert.equal((await denied.pair()).status, 403);
  assert.equal(denied.host.status().state, "off");
  const timed = await open(t, { consentMs: 100 });
  assert.equal((await timed.pair()).status, 403);
  const expired = await open(t, { inviteMs: 100 });
  await wait(110);
  assert.equal(expired.host.status().state, "off");
});
test("desktop acknowledgement, echo, stale writes and concurrent edits", async (t) => {
  let pending;
  const { host, post } = await approved(t, {
    onWrite: (req) => {
      pending = req;
    },
  });
  const store = '{"name":"updated"}';
  const write = post("/write", { revision: 0, store });
  while (!pending) await wait(3);
  assert.equal(pending.before, sample.store);
  assert.equal((await post("/write", { revision: 0, store })).status, 409);
  host.resolveWrite(pending.id, true);
  host.publish({ selection, store });
  assert.equal((await write).text, '{"revision":1}');
  assert.equal((await post("/sync", { revision: 1 })).status, 204);
  assert.equal((await post("/write", { revision: 0, store })).status, 409);
  pending = undefined;
  const conflict = post("/write", { revision: 1, store: sample.store });
  while (!pending) await wait(3);
  host.publish({ selection, store: '{"name":"desktop edited"}' });
  host.resolveWrite(pending.id, true);
  assert.equal((await conflict).status, 409);
  assert.equal((await post("/sync", { revision: 2 })).status, 204);
});
test("models are pinned to desktop selection, streams arrive incrementally and stop on revoke", async (t) => {
  const events = [];
  let aborted = false;
  const { post, host } = await approved(t, {
    forward: async (path, body, signal) => {
      events.push({ path, body });
      if (path === "/rates") return Response.json({ quotes: [] });
      return new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(Buffer.from("data: first\n\n"));
            signal.addEventListener("abort", () => {
              aborted = true;
              controller.error(new Error("cancelled"));
            });
          },
        }),
        { headers: { "Content-Type": "text/event-stream" } },
      );
    },
  });
  assert.equal(
    (await post("/generate", { selection: { ...selection, model: "other" } }))
      .status,
    409,
  );
  assert.equal((await post("/generate", {})).status, 409);
  assert.equal(events.length, 0);
  assert.equal((await post("/rates", { requests: [] })).text, '{"quotes":[]}');
  const result = post(
    "/generate",
    { selection, question: "example" },
    {},
    (chunk) => {
      if (chunk === "data: first\n\n") host.stop();
    },
  );
  await assert.rejects(result);
  assert.equal(aborted, true);
  assert.equal(events.length, 2);
  assert.equal(host.status().state, "off");
});
