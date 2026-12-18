import { bridgeResponse } from "./native-request";
import { agentInput, agentMessages } from "./agent-protocol";
import { agentStream } from "../server/agent-stream";
import { z } from "zod";
import {
  apiIds,
  providers,
  validModel,
  type ApiId,
  type ProviderState,
} from "./providers";
import { apiLayout, listModels } from "../server/api-models";
import { referenceRates } from "../server/reference-rates";
import { ratesBody } from "./rates-client";
import { allowedFor, prompt, validate } from "./layout-language";
import type { DeviceTransport } from "./transport";

type Chunk = { id: string; bytes: string };
type Operation =
  | { action: "models"; provider: ApiId; key?: string }
  | { action: "generate"; provider: ApiId }
  | { action: "rates" };
export type NativeRequest = Operation & {
  id: string;
  body?: string;
  query?: string;
};
export interface NativeProvider {
  keys(): Promise<Partial<Record<ApiId, boolean>>>;
  update(options: {
    provider: ApiId;
    key?: string;
    remove: boolean;
  }): Promise<void>;
  request(data: NativeRequest): Promise<{ status: number; text?: string }>;
  cancel(data: { id: string }): Promise<void>;
  addListener(
    name: "chunk",
    callback: (event: Chunk) => void,
  ): Promise<{ remove(): Promise<void> }>;
}

// The native host builds the URL and attaches the credential. Transport a
// byte stream, preserving UTF-8 and SSE boundaries across bridge callbacks.
function upstream(plugin: NativeProvider, op: Operation): typeof fetch {
  return async (url, init) => {
    const id = crypto.randomUUID();
    const signal = init?.signal;
    signal?.throwIfAborted();
    const stream = op.action === "generate";
    const options: NativeRequest = { ...op, id };
    if (stream) options.body = String(init?.body);
    if (op.action === "rates")
      options.query = new URL(String(url)).search.slice(1);
    return bridgeResponse(plugin, options, signal);
  };
}
const provider = z.enum(apiIds);
const model = z.string().refine(validModel);
const select = z.strictObject({ provider, model });
const settings = z.strictObject({
  action: z.enum(["select", "models", "remove"]),
  provider,
  key: z
    .string()
    .max(4096)
    .regex(/^[!-~]+$/)
    .optional(),
  model: model.optional(),
});
const preferences = "what-if.device.models.v1";
function error(message: string, status = 400) {
  return Response.json({ error: message }, { status });
}

export async function connectDevice(
  plugin: NativeProvider,
  share: NonNullable<DeviceTransport["share"]>,
  storage: Pick<Storage, "getItem" | "setItem">,
) {
  const saved = await plugin.keys();
  const keys: ProviderState["keys"] = {};
  const models: ProviderState["models"] = {};
  let preferencesData;
  try {
    preferencesData = JSON.parse(storage.getItem(preferences) ?? "{}");
  } catch {
    /* defaults */
  }
  for (const id of apiIds) {
    if (saved[id] === true) keys[id] = "saved";
    const idModel = model.safeParse(preferencesData?.models?.[id]);
    if (idModel.success) models[id] = idModel.data;
  }
  function preferred(candidate?: unknown) {
    const valid = provider.safeParse(candidate);
    const id =
      (valid.success && keys[valid.data]
        ? valid.data
        : apiIds.find((p) => keys[p])) ?? "openai";
    return { provider: id, model: models[id] ?? providers[id].models[0] };
  }
  let active = preferred(preferencesData?.provider);
  function state(): ProviderState {
    return {
      keys: { ...keys },
      models: { ...models },
      local: true,
      terminal: false,
      platform: "mobile",
      active,
    };
  }
  const transport: DeviceTransport = {
    share,
    async request(path, init) {
      const input = JSON.parse(String(init.body));
      const timeout = AbortSignal.timeout(45_000);
      const signal = init.signal
        ? AbortSignal.any([init.signal, timeout])
        : timeout;
      signal.throwIfAborted();
      try {
        if (path === "/api/rates") {
          const { requests } = ratesBody.parse(input);
          return Response.json({
            quotes: await referenceRates(
              requests,
              signal,
              upstream(plugin, { action: "rates" }),
            ),
          });
        }
        if (path === "/api/providers") {
          const parsed = settings.safeParse(input);
          if (!parsed.success)
            return error("Check the provider, model ID and key.");
          const { action, provider: id, key, model: selected } = parsed.data;
          if (action === "remove") {
            await plugin.update({ provider: id, remove: true });
            delete keys[id];
            active = preferred(active.provider);
          } else {
            if (!key && !keys[id]) return error("Enter an API key first.", 401);
            if (action === "models") {
              // The native bridge ignores the URL, so a second page would
              // send the key again for the same first page.
              const options = await listModels(
                id,
                "",
                signal,
                upstream(plugin, { action, provider: id, key }),
                1,
              );
              return options?.length
                ? Response.json({ models: options })
                : error("Check the key or enter a model ID manually.");
            }
            if (!selected) return error("Enter a valid model ID.");
            if (key) {
              await plugin.update({ provider: id, key, remove: false });
              keys[id] = "saved";
            }
            models[id] = selected;
            active = preferred(id);
          }
          // Only model identifiers are stored in web storage. Native keys
          // remain bound to the provider the user explicitly selected.
          try {
            storage.setItem(
              preferences,
              JSON.stringify({ provider: active.provider, models }),
            );
          } catch {
            /* The selection still works for this session. */
          }
          return Response.json(state());
        }
        if (path !== "/api/generate" && path !== "/api/agent")
          return error("Unavailable.", 404);
        const next = select.parse(input.selection);
        if (active.provider !== next.provider || next.model !== active.model)
          return error("Model changed.", 409);
        if (!keys[next.provider]) return error("Connect a provider.", 401);
        if (path === "/api/agent") {
          const parsed = agentInput.safeParse(input);
          if (!parsed.success) return error("Invalid request.", 400);
          const { system, user } = agentMessages(parsed.data);
          return await apiLayout(
            next.provider,
            "",
            next.model,
            system,
            user,
            signal,
            undefined,
            upstream(plugin, { action: "generate", provider: next.provider }),
            agentStream(!!parsed.data.excerpt),
          );
        }
        const personal = input.account === "personal";
        const previous =
          input.previous === undefined ? undefined : validate(input.previous);
        if (previous === null || (previous && !allowedFor(previous, personal)))
          return error("Invalid layout.");
        const question = z.string().min(1).max(500).parse(input.question);
        const day = z.number().int().min(1).max(31);
        const dates = personal
          ? undefined
          : z
              .strictObject({
                invoice: day,
                purchase: day,
                locked: z.boolean(),
              })
              .parse(input.dates);
        return await apiLayout(
          next.provider,
          "",
          next.model,
          prompt(previous, personal, input.dashboardOnly === true),
          JSON.stringify({ question, dates }),
          signal,
          previous,
          upstream(plugin, { action: "generate", provider: next.provider }),
        );
      } catch {
        signal.throwIfAborted();
        return error(
          "Device connection unavailable. Check your network and provider settings.",
          502,
        );
      }
    },
  };
  return { state: state(), transport };
}
