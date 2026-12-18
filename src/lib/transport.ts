// Only the bundled mobile entry installs a native transport. Browser builds
// keep the existing same-origin API and its server-side request checks.
type Path = "/api/generate" | "/api/agent" | "/api/rates" | "/api/providers";
export interface DeviceTransport {
  request(path: Path, init: RequestInit): Promise<Response>;
  share?(name: string, text: string): Promise<void>;
}
let device: DeviceTransport | undefined;
export function installTransport(adapter: DeviceTransport) {
  device = adapter;
}
let desktop: DeviceTransport["request"] | undefined;
export function setDesktopTransport(request?: DeviceTransport["request"]) {
  desktop = request;
}
export function post(path: Path, init: RequestInit) {
  if (desktop) return desktop(path, init);
  return device ? device.request(path, init) : fetch(path, init);
}
export function usesDeviceShare() {
  return !!device?.share;
}
export function deviceShare(name: string, text: string) {
  return device?.share?.(name, text);
}
