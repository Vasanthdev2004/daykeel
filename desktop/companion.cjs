// A single approved mobile session, separate from the desktop Next listener.
// Requests carry capabilities in Authorization only. Neither tokens nor the
// ephemeral private key enter a URL sent over HTTP, a log, or a profile file.
const { createServer } = require("node:https");
const {
  randomBytes,
  timingSafeEqual,
  X509Certificate,
} = require("node:crypto");
const { networkInterfaces } = require("node:os");
const { isIPv4 } = require("node:net");
const { once } = require("node:events");

const LIMIT = 12 * 1024 * 1024;
// Keep in sync with src/lib/companion.ts. Older phones would drop unknown
// basket purchases on the next whole-workspace write, even for an unrelated edit.
const pairingProtocol = 3;
const DAY = 24 * 60 * 60 * 1000;
const secret = () => randomBytes(32).toString("hex");

function privateAddresses() {
  // Keep VM adapters selectable, after the likely physical interfaces.
  const virtual = (name) =>
    Number(/vEthernet|hyper-v|vmware|vbox|docker|^utun|^br-/i.test(name));
  const interfaces = Object.entries(networkInterfaces())
    .sort(([a], [b]) => virtual(a) - virtual(b))
    .flatMap(([, entries]) => entries);
  return [
    ...new Set(
      interfaces
        .filter(
          (item) =>
            item &&
            !item.internal &&
            isIPv4(item.address) &&
            /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(item.address),
        )
        .map((item) => item.address),
    ),
  ];
}
function authorized(req, token) {
  const value = req.headers.authorization;
  return (
    !!token &&
    /^Bearer [a-f0-9]{64}$/.test(value || "") &&
    timingSafeEqual(Buffer.from(value.slice(7)), Buffer.from(token))
  );
}
function record(value) {
  return value && typeof value === "object" && !Array.isArray(value);
}
function matches(value, ...fields) {
  return (
    record(value) &&
    Object.keys(value).length === fields.length &&
    fields.every((key) => Object.hasOwn(value, key))
  );
}
function model(value) {
  return (
    matches(value, "provider", "model") &&
    typeof value.provider === "string" &&
    typeof value.model === "string" &&
    /^[a-z]{1,20}$/.test(value.provider) &&
    /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,149}$/.test(value.model)
  );
}
function sameModel(a, b) {
  return a.provider === b.provider && a.model === b.model;
}
function respond(res, status, body, callback) {
  if (res.destroyed || res.writableEnded) return;
  if (res.headersSent) return res.destroy();
  const text = body === undefined ? "" : JSON.stringify(body);
  const tooBig = Buffer.byteLength(text) > LIMIT;
  if (body !== undefined && !tooBig)
    res.setHeader("Content-Type", "application/json");
  res.writeHead(tooBig ? 413 : status);
  res.end(tooBig ? "" : text, callback);
}
async function read(req, max) {
  if (Number(req.headers["content-length"]) > max) throw 413;
  const chunks = [];
  let size = 0;
  for await (const data of req.iterator({ destroyOnReturn: false })) {
    size += data.length;
    if (size > max) throw 413;
    chunks.push(data);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (record(body)) return body;
  } catch {}
  throw 400;
}

async function certificate(addresses) {
  const { generate } = require("selfsigned");
  const pair = await generate(
    [{ name: "commonName", value: "Daykeel desktop" }],
    {
      keyType: "ec",
      curve: "P-256",
      algorithm: "sha256",
      notBeforeDate: new Date(Date.now() - 120000),
      notAfterDate: new Date(Date.now() + DAY),
      extensions: [
        { name: "basicConstraints", cA: false, critical: true },
        { name: "keyUsage", digitalSignature: true, critical: true },
        { name: "extKeyUsage", serverAuth: true },
        {
          name: "subjectAltName",
          altNames: addresses.map((ip) => ({ type: 7, ip })),
        },
      ],
    },
  );
  const pin = new X509Certificate(pair.cert).fingerprint256
    .replaceAll(":", "")
    .toLowerCase();
  return { pin, cert: pair.cert, key: pair.private };
}

// The renderer never receives the host object, network primitives or callbacks.
// Test adapters can replace the interface list with a loopback-only fixture.
function companion({
  onStatus,
  onWrite,
  forward,
  interfaces = privateAddresses,
  aliases = [],
  inviteMs = 180000,
  consentMs = 55000,
  writeMs = 10000,
  idleMs = 600000,
}) {
  let current,
    snapshot,
    revision = 0;
  const status = () => current?.view ?? { state: "off" };
  function update(s, view) {
    if (s !== current) return;
    s.view = view;
    onStatus(view);
  }
  function active(s) {
    if (s !== current || !s.auth) return;
    clearTimeout(s.timer);
    s.deadline = Math.min(s.end, s.busy.size ? Infinity : Date.now() + idleMs);
    s.timer = setTimeout(
      () => {
        if (current === s) stop();
      },
      Math.max(1, s.deadline - Date.now()),
    );
  }
  function publish(next) {
    if (
      !matches(next, "store", "selection") ||
      typeof next.store !== "string" ||
      Buffer.byteLength(next.store) > LIMIT ||
      !model(next.selection)
    ) {
      snapshot = undefined;
      stop();
      return;
    }
    if (
      snapshot &&
      (snapshot.store !== next.store ||
        !sameModel(next.selection, snapshot.selection))
    )
      revision++;
    snapshot = { store: next.store, selection: { ...next.selection } };
  }
  function stop() {
    const s = current;
    if (!s) return;
    current = undefined;
    clearTimeout(s.timer);
    s.auth = undefined;
    s.invite = undefined;
    s.cancel.abort();
    s.write?.finish(409);
    s.server?.close();
    for (const socket of s.sockets) socket.destroy();
    onStatus({ state: "off" });
  }
  function end(s, res, code) {
    // Release the final pair/disconnect response before closing its own TLS
    // socket. All capabilities and ongoing requests are revoked immediately.
    if (s !== current) return;
    respond(res, code, code === 200 ? {} : undefined);
    stop();
  }
  function approve(allow) {
    const s = current;
    if (!s || s.view.state !== "pending") return;
    const res = s.pair;
    s.pair = undefined;
    if (
      allow !== true ||
      !snapshot ||
      Date.now() >= s.view.expires ||
      res.destroyed
    )
      return end(s, res, 403);
    clearTimeout(s.timer);
    s.auth = secret();
    active(s);
    update(s, { state: "connected" });
    respond(res, 200, { token: s.auth, protocol: pairingProtocol });
  }
  function resolveWrite(id, accepted, canonical) {
    const w = current?.write;
    if (!w || id !== w.id) return;
    const store = canonical ?? w.store;
    if (
      accepted !== true ||
      !snapshot ||
      typeof store !== "string" ||
      !store ||
      Buffer.byteLength(store) > LIMIT ||
      (snapshot.store !== w.before && snapshot.store !== store)
    )
      return w.finish(409);
    // Applying the renderer's echo before or after its ACK yields one version.
    publish({ store, selection: snapshot.selection });
    w.finish(200);
  }
  function write(s, body, res) {
    if (
      !matches(body, "revision", "store") ||
      !Number.isSafeInteger(body.revision) ||
      typeof body.store !== "string" ||
      !body.store
    )
      return respond(res, 400);
    if (s.write || body.revision !== revision) return respond(res, 409);
    if (body.store === snapshot.store) return respond(res, 200, { revision });
    const request = { id: secret(), before: snapshot.store, store: body.store };
    const timer = setTimeout(() => finish(409), writeMs);
    function finish(code) {
      if (s.write?.id !== request.id) return;
      clearTimeout(timer);
      s.write = undefined;
      respond(res, code, code === 200 ? { revision } : undefined);
    }
    s.write = { ...request, finish };
    res.once("close", () => finish(409));
    onWrite(request);
  }
  async function relay(s, path, body, res) {
    if (s.busy.has(path)) return respond(res, 429);
    if (path === "/generate") {
      if (
        !model(body.selection) ||
        !sameModel(body.selection, snapshot.selection)
      )
        return respond(res, 409);
      body.selection = { ...snapshot.selection };
    }
    const disconnect = new AbortController();
    res.once("close", () => disconnect.abort());
    const signal = AbortSignal.any([
      s.cancel.signal,
      disconnect.signal,
      AbortSignal.timeout(100000),
    ]);
    s.busy.add(path);
    active(s);
    try {
      const reply = await forward(path, body, signal);
      signal.throwIfAborted();
      if (!reply.ok || !reply.body) {
        await reply.body?.cancel();
        return respond(res, reply.status >= 400 ? reply.status : 502);
      }
      const type =
        path === "/generate" ? "text/event-stream" : "application/json";
      if (reply.headers.get("content-type")?.split(";")[0] !== type) {
        await reply.body.cancel();
        return respond(res, 502);
      }
      res.writeHead(200, { "Content-Type": type });
      let bytes = 0;
      for await (const chunk of reply.body) {
        signal.throwIfAborted();
        bytes += chunk.length;
        if (bytes > LIMIT) throw 413;
        if (!res.write(chunk)) await once(res, "drain", { signal });
      }
      res.end();
    } finally {
      s.busy.delete(path);
      active(s);
    }
  }
  async function handle(s, req, res) {
    res.setHeader("Connection", "close");
    res.setHeader("Cache-Control", "no-store");
    if (
      current !== s ||
      !s.hosts?.has(req.headers.host) ||
      req.headers.origin !== undefined
    )
      return respond(res, 403);
    if (req.method !== "POST") return respond(res, 405);
    const path = req.url;
    if (
      ![
        "/pair",
        "/sync",
        "/write",
        "/generate",
        "/rates",
        "/disconnect",
      ].includes(path)
    )
      return respond(res, 404);
    const pairing = path === "/pair";
    if (s.auth && Date.now() >= s.deadline) return stop();
    if (!authorized(req, pairing ? s.invite : s.auth)) return respond(res, 401);
    if (
      req.headers["content-type"]?.split(";")[0].trim().toLowerCase() !==
      "application/json"
    )
      return respond(res, 415);
    const body = await read(
      req,
      path === "/write" ? LIMIT : path === "/generate" ? 16384 : 8192,
    );
    // Recheck after the asynchronous read. Two clients may race for an invite.
    if (s !== current || !authorized(req, pairing ? s.invite : s.auth))
      return respond(res, 401);
    if (pairing) {
      if (
        Date.now() >= s.view.expires ||
        typeof body.code !== "string" ||
        !/^\d{6}$/.test(body.code)
      )
        return respond(res, 400);
      if (body.protocol !== pairingProtocol) return respond(res, 409);
      if (!matches(body, "code", "protocol")) return respond(res, 400);
      s.invite = undefined;
      s.pair = res;
      clearTimeout(s.timer);
      s.timer = setTimeout(() => approve(false), consentMs);
      res.once("close", () => {
        if (current === s && s.pair === res) stop();
      });
      return update(s, {
        state: "pending",
        code: body.code,
        expires: Date.now() + consentMs,
      });
    }
    active(s);
    if (path === "/disconnect")
      return matches(body) ? end(s, res, 200) : respond(res, 400);
    if (!snapshot) return respond(res, 503);
    if (path === "/sync") {
      if (
        !matches(body, "revision") ||
        !Number.isSafeInteger(body.revision) ||
        body.revision < -1
      )
        return respond(res, 400);
      return body.revision === revision
        ? respond(res, 204)
        : respond(res, 200, { revision, ...snapshot });
    }
    if (path === "/write") return write(s, body, res);
    return relay(s, path, body, res);
  }
  async function start(ip) {
    if (current || !interfaces().includes(ip) || !snapshot)
      throw new Error(
        "Choose an available local network address and reopen the workspace.",
      );
    const addresses = [ip, ...aliases];
    const s = (current = {
      cancel: new AbortController(),
      sockets: new Set(),
      busy: new Set(),
      end: Date.now() + DAY,
    });
    try {
      const { pin, key, cert } = await certificate(addresses);
      if (s !== current) throw new Error("Pairing cancelled.");
      s.server = createServer(
        {
          key,
          cert,
          minVersion: "TLSv1.2",
          handshakeTimeout: 5000,
          requestTimeout: 15000,
          headersTimeout: 7000,
          maxHeaderSize: 8192,
        },
        (req, res) => {
          handle(s, req, res).catch((error) =>
            respond(res, typeof error === "number" ? error : 502),
          );
        },
      );
      s.server.maxConnections = 12;
      s.server.on("connection", (socket) => {
        s.sockets.add(socket);
        socket.once("close", () => s.sockets.delete(socket));
      });
      s.server.listen({ host: ip, port: 0, exclusive: true });
      await once(s.server, "listening", { signal: s.cancel.signal });
      s.server.on("error", () => {
        if (current === s) stop();
      });
      const port = s.server.address().port;
      s.hosts = new Set(addresses.map((a) => a + ":" + port));
      s.invite = secret();
      const link =
        "whatif://pair#host=" +
        ip +
        ":" +
        port +
        "&pin=" +
        pin +
        "&token=" +
        s.invite;
      s.timer = setTimeout(stop, inviteMs);
      update(s, { state: "inviting", link, expires: Date.now() + inviteMs });
      return status();
    } catch {
      if (current === s) stop();
      throw new Error("Could not start pairing on this address.");
    }
  }
  return { interfaces, status, start, stop, approve, publish, resolveWrite };
}
module.exports = { companion, privateAddresses };
