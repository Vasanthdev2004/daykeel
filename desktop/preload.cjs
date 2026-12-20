// Adapted from T3 Tools Inc. apps/desktop/src/preload.ts @ 0cf50e1.
// MIT, see ../third-party/LICENSE.shell. Each operation has one fixed channel.
const { contextBridge, ipcRenderer } = require("electron");
function subscribe(channel, callback) {
  if (typeof callback !== "function")
    throw new TypeError("Expected a callback");
  const listener = (_event, data) => callback(data);
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}
contextBridge.exposeInMainWorld("whatIfDesktop", {
  interfaces: () => ipcRenderer.invoke("pair:interfaces"),
  start: (ip) => ipcRenderer.invoke("pair:start", ip),
  stop: () => ipcRenderer.invoke("pair:stop"),
  approve: (allow) => ipcRenderer.invoke("pair:approve", allow),
  status: () => ipcRenderer.invoke("pair:status"),
  publish: (snapshot) => ipcRenderer.send("pair:publish", snapshot),
  clearSnapshot: () => ipcRenderer.send("pair:publish", null),
  resolveWrite: (id, accepted, canonical) =>
    ipcRenderer.send("pair:resolve", id, accepted, canonical),
  onStatus: (callback) => subscribe("pair:state", callback),
  onWrite: (callback) => subscribe("pair:write", callback),
});
