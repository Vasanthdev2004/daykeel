// Main-process capabilities are scoped to the verified workspace document.
const { ipcMain } = require("electron");
const { companion } = require("./companion.cjs");

module.exports = function connect(contents, origin, token, fixture) {
  function valid(event) {
    const frame = event.senderFrame;
    return (
      !contents.isDestroyed() &&
      event.sender === contents &&
      frame &&
      frame === contents.mainFrame &&
      frame.origin === origin &&
      URL.parse(frame.url)?.pathname === "/"
    );
  }
  function emit(channel, value) {
    if (!contents.isDestroyed() && contents.mainFrame.origin === origin)
      contents.send(channel, value);
  }
  const host = companion({
    interfaces: fixture?.interfaces,
    aliases: fixture?.aliases,
    onStatus: (data) => {
      emit("pair:state", data);
      fixture?.status(host, data);
    },
    onWrite: (data) => emit("pair:write", data),
    async forward(path, body, signal) {
      fixture?.authorize(path, body);
      const endpoint =
        path === "/generate"
          ? body.agent === true
            ? "/api/agent"
            : "/api/generate"
          : path === "/rates"
            ? "/api/rates"
            : null;
      if (!endpoint) throw new Error("Unknown operation");
      // Resolve only this desktop session's provider cookie. No headers
      // provided by the phone are forwarded to the private Next listener.
      const [saved] = await contents.session.cookies.get({
        url: origin + endpoint,
        name: "what-if-provider-v1",
      });
      const headers = {
        origin,
        "x-what-if": "1",
        "x-what-if-launch": token,
        "content-type": "application/json",
        "accept-encoding": "identity",
      };
      if (saved && /^[a-f0-9]{64}$/.test(saved.value))
        headers.cookie = "what-if-provider-v1=" + saved.value;
      return fetch(origin + endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal,
        redirect: "error",
      });
    },
  });
  for (const command of ["interfaces", "start", "stop", "approve", "status"]) {
    ipcMain.handle("pair:" + command, (event, arg) => {
      if (!valid(event)) throw new Error("Workspace unavailable.");
      return host[command](arg);
    });
  }
  ipcMain.on("pair:publish", (event, state) => {
    if (valid(event)) {
      host.publish(state);
      fixture?.published(host, state);
    }
  });
  ipcMain.on("pair:resolve", (event, id, accepted, canonical) => {
    if (valid(event)) host.resolveWrite(id, accepted, canonical);
  });
  // A new renderer starts locked. Drop its predecessor's workspace as well
  // as revoking the phone, even when the old renderer crashed.
  const clearSnapshot = () => host.publish(null);
  contents.on("render-process-gone", clearSnapshot);
  contents.on("destroyed", clearSnapshot);
  contents.on("did-start-navigation", (_event, _url, inPlace, main) => {
    if (main && !inPlace) clearSnapshot();
  });
  return host;
};
