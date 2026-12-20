/* Pairing fragment adapted from apps/mobile/src/features/connection/pairing.ts
   @ 0cf50e1. MIT, see LICENSE.shell. */
import { z } from "zod";
import { bridgeResponse } from "./native-request";
import { parseStore, serializeStore, type Store } from "./tools";
import {
  providerIds,
  validModel,
  type ProviderState,
  type Selection,
} from "./providers";
import { setDesktopTransport, type DeviceTransport } from "./transport";
import type { NativeProvider } from "./device";

export type HostStatus = {
  state: "off" | "inviting" | "pending" | "connected";
  link?: string;
  expires?: number;
  code?: string;
};
export type HostWrite = { id: string; before: string; store: string };
export interface Desktop {
  interfaces(): Promise<string[]>;
  start(ip: string): Promise<HostStatus>;
  stop(): Promise<void>;
  approve(allow: boolean): Promise<void>;
  status(): Promise<HostStatus>;
  publish(data: { store: string; selection: Selection }): void;
  clearSnapshot?(): void;
  resolveWrite(id: string, accepted: boolean, canonical?: string): void;
  onStatus(callback: (status: HostStatus) => void): () => void;
  onWrite(callback: (write: HostWrite) => void): () => void;
}
declare global {
  interface Window {
    whatIfDesktop?: Desktop;
  }
}
type Ticket = { host: string; pin: string; token: string };
type Action = "pair" | "sync" | "write" | "generate" | "rates" | "disconnect";
type Request = Ticket & { action: Action; body: string; id: string };
export type LinkPlugin = Pick<NativeProvider, "cancel" | "addListener"> & {
  request(data: Request): Promise<{ status: number; text?: string }>;
};
const secret = z.string().regex(/^[a-f0-9]{64}$/);
// Keep in sync with desktop/companion.cjs. Both peers must preserve every
// named workspace and decision scorecard on each write. Never retry a legacy grant.
const pairingProtocol = 5;
const version = z.number().int().nonnegative().safe();
const snapshot = z.strictObject({
  revision: version,
  store: z.string().max(12 * 1024 * 1024),
  selection: z.strictObject({
    provider: z.enum(providerIds),
    model: z.string().refine(validModel),
  }),
});

export function parseInvitation(link: string): Ticket | null {
  const prefix = "whatif://pair#";
  if (
    link.length > 320 ||
    !link.startsWith(prefix) ||
    /[\s?#]/.test(link.slice(prefix.length))
  )
    return null;
  const params = new URLSearchParams(link.slice(prefix.length));
  if (Array.from(params).length !== 3) return null;
  const host = params.get("host"),
    pin = params.get("pin"),
    token = params.get("token");
  if (
    !host ||
    !pin ||
    !token ||
    !secret.safeParse(pin).success ||
    !secret.safeParse(token).success
  )
    return null;
  if (
    !/^(?:[1-9]\d{0,2}\.)((?:0|[1-9]\d{0,2})\.){2}(?:0|[1-9]\d{0,2}):[1-9]\d{3,4}$/.test(
      host,
    )
  )
    return null;
  const [ip, port] = host.split(":");
  const bytes = ip.split(".").map(Number);
  const [a, b] = bytes;
  if (bytes.some((n) => n > 255) || Number(port) < 1024 || Number(port) > 65535)
    return null;
  if (!(
    a === 10 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  ))
    return null;
  return { host, pin, token };
}

function call(
  plugin: LinkPlugin,
  ticket: Ticket,
  action: Action,
  body: string,
  signal?: AbortSignal | null,
) {
  return bridgeResponse(
    plugin,
    { ...ticket, action, id: crypto.randomUUID(), body },
    signal,
  );
}
type View = { store: Store; providers: ProviderState };
type Watcher = (view: View, conflict: boolean) => void;

// One serialized CAS writer. A concurrent desktop edit always wins, even if
// a gesture on the phone queued a second change while the first was in flight.
export class PhoneSession {
  private revision = -1;
  private acknowledged = "";
  private desired = "";
  private busy = false;
  private writing = false;
  private watch?: Watcher;
  private editing?: () => boolean;
  private deferred?: z.infer<typeof snapshot>;
  private timer?: ReturnType<typeof setTimeout>;
  private lifetime = new AbortController();
  current!: View;
  constructor(
    private plugin: LinkPlugin,
    private ticket: Ticket,
  ) {}
  private async sync(force = false) {
    const revision = force ? -1 : (this.deferred?.revision ?? this.revision);
    const response = await call(
      this.plugin,
      this.ticket,
      "sync",
      JSON.stringify({ revision }),
      this.lifetime.signal,
    );
    if (
      response.status !== 200 &&
      (response.status !== 204 || force || revision < 0)
    )
      throw Error("Desktop unavailable");
    const result =
      response.status === 200
        ? snapshot.parse(await response.json())
        : this.deferred;
    if (!result) return;
    this.lifetime.signal.throwIfAborted();
    const conflict = force || this.desired !== this.acknowledged;
    // Keep polling for revocation while a form is open. Retain the original
    // revision for writes until the user has actually seen the new ledger.
    if (!conflict && this.editing?.()) {
      if (!this.deferred && phone.session === this)
        update({ ...phone, deferred: true });
      this.deferred = result;
      return;
    }
    this.deferred = undefined;
    if (phone.session === this && phone.deferred)
      update({ ...phone, deferred: false });
    const store = parseStore(result.store);
    this.acknowledged = this.desired = serializeStore(store);
    this.revision = result.revision;
    this.current = {
      store,
      providers: {
        active: result.selection,
        keys: {},
        models: {},
        local: false,
        terminal: false,
        platform: "linked",
      },
    };
    this.watch?.(this.current, conflict);
  }
  async initialize() {
    await this.sync();
    return this;
  }
  subscribe(listener: Watcher, editing?: () => boolean) {
    this.watch = listener;
    this.editing = editing;
    this.schedule();
    return () => {
      this.watch = undefined;
      this.editing = undefined;
      clearTimeout(this.timer);
    };
  }
  edit(store: Store) {
    const next = serializeStore(store);
    if (next === this.desired) return;
    this.desired = next;
    this.refreshSaving();
    this.schedule();
  }
  private schedule() {
    if (this.busy || !this.watch || this.lifetime.signal.aborted) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(
      () => void this.tick(),
      this.desired === this.acknowledged ? 1200 : 90,
    );
  }
  private async tick() {
    this.busy = true;
    try {
      const store = this.desired;
      if (store === this.acknowledged) await this.sync();
      else {
        this.writing = true;
        const response = await call(
          this.plugin,
          this.ticket,
          "write",
          JSON.stringify({ revision: this.revision, store }),
          this.lifetime.signal,
        );
        if (response.status === 409) await this.sync(true);
        else {
          if (response.status !== 200) throw Error("Write failed");
          this.revision = version.parse((await response.json()).revision);
          this.acknowledged = store;
        }
      }
    } catch {
      if (!this.lifetime.signal.aborted && phone.session === this)
        disconnectPhone(
          "Desktop connection lost. Check any recent edits on the desktop.",
        );
    } finally {
      this.busy = false;
      this.writing = false;
      this.refreshSaving();
      this.schedule();
    }
  }
  request: DeviceTransport["request"] = (path, init) => {
    if (path === "/api/providers")
      return Promise.resolve(new Response(null, { status: 403 }));
    const signal = init.signal
      ? AbortSignal.any([this.lifetime.signal, init.signal])
      : this.lifetime.signal;
    return call(
      this.plugin,
      this.ticket,
      path === "/api/rates" ? "rates" : "generate",
      String(init.body),
      signal,
    );
  };
  private refreshSaving() {
    if (phone.session === this && Boolean(phone.saving) !== this.pending)
      update({ ...phone, saving: this.pending });
  }
  get pending() {
    return this.writing || this.desired !== this.acknowledged;
  }
  close() {
    clearTimeout(this.timer);
    this.lifetime.abort();
    void call(this.plugin, this.ticket, "disconnect", "{}").catch(() => {});
  }
}

type Phone = {
  phase: "off" | "incoming" | "waiting" | "connected";
  ticket?: Ticket;
  code?: string;
  session?: PhoneSession;
  saving?: boolean;
  deferred?: boolean;
  message?: string;
};
const idle: Phone = { phase: "off" };
let phone = idle;
let plugin: LinkPlugin | undefined;
let attempt: AbortController | undefined;
const listeners = new Set<() => void>();
export const getPhone = () => phone;
export const noPhone = () => idle;
export function observePhone(callback: () => void) {
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}
function update(next: Phone) {
  phone = next;
  listeners.forEach((fn) => fn());
}
export function installLink(native: LinkPlugin) {
  plugin = native;
}
export function offerLink(url: string) {
  if (!plugin || phone.phase === "connected" || phone.phase === "waiting")
    return;
  const ticket = parseInvitation(url);
  if (ticket) update({ phase: "incoming", ticket });
}
export function disconnectPhone(message?: string) {
  attempt?.abort();
  attempt = undefined;
  const session = phone.session;
  session?.close();
  setDesktopTransport();
  update({
    phase: "off",
    message:
      message ??
      (session?.pending
        ? "Disconnected. Check any recent edits on the desktop."
        : undefined),
  });
}
export async function connectPhone(ticket: Ticket) {
  if (!plugin || phone.session || attempt) return;
  const controller = (attempt = new AbortController());
  const code = String(
    crypto.getRandomValues(new Uint32Array(1))[0] % 1000000,
  ).padStart(6, "0");
  update({ phase: "waiting", code, ticket });
  let session: PhoneSession | undefined;
  const incompatible = Error(
    "Pairing code or app version rejected. Update Daykeel on both devices and request a new code.",
  );
  try {
    const response = await call(
      plugin,
      ticket,
      "pair",
      JSON.stringify({ code, protocol: pairingProtocol }),
      controller.signal,
    );
    // Earlier desktops return 400 for any extra field in the pair request.
    if (response.status === 400 || response.status === 409) throw incompatible;
    if (response.status !== 200) throw Error("Rejected");
    const grant = await response.json();
    const token = secret.parse(grant.token);
    session = new PhoneSession(plugin, { ...ticket, token });
    if (grant.protocol !== pairingProtocol) throw incompatible;
    controller.signal.throwIfAborted();
    await session.initialize();
    controller.signal.throwIfAborted();
    setDesktopTransport(session.request);
    update({ phase: "connected", session });
  } catch (error) {
    session?.close();
    if (!controller.signal.aborted)
      update({
        phase: "off",
        message:
          error === incompatible
            ? incompatible.message
            : "Couldn’t pair. Check Wi-Fi and desktop approval, then request a new code.",
      });
  } finally {
    if (attempt === controller) attempt = undefined;
  }
}
