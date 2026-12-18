import {
  apiKey,
  loadProfile,
  localRequest,
  readToken,
} from "../../../server/provider-store";
import { streamLayout } from "../../../server/layout-stream";
import { streamCodexLayout } from "../../../server/codex-stream";
import { apiLayout } from "../../../server/api-models";
import { codexSignedIn, streamCliLayout } from "../../../server/cli";
import { isCli, providerIds } from "../../../lib/providers";
import { z } from "zod";
import { allowedFor, prompt, validate } from "../../../lib/layout-language";
import { maxLayoutLength } from "../../../lib/dashboard-catalog";

const input = z
  .object({
    selection: z
      .strictObject({
        provider: z.enum(providerIds),
        model: z.string().max(150),
      })
      .optional(),
    question: z.string().min(1).max(500),
    dashboardOnly: z.literal(true).optional(),
    previous: z.string().max(maxLayoutLength).optional(),
    account: z.literal("personal").optional(),
    dates: z
      .object({
        invoice: z.number().int().min(1).max(31),
        purchase: z.number().int().min(1).max(31),
        locked: z.boolean(),
      })
      .optional(),
  })
  .strict();

export async function POST(request: Request) {
  if (!localRequest(request)) return new Response(null, { status: 403 });
  try {
    const profile = await loadProfile(readToken(request));
    const { provider, model } = profile.active;
    if (!request.headers.get("content-type")?.startsWith("application/json"))
      return new Response(null, { status: 415 });
    const data = input.safeParse(await request.json().catch(() => null));
    if (!data.success) return new Response(null, { status: 400 });
    const { question, dates, selection, dashboardOnly } = data.data;
    const previous =
      data.data.previous === undefined
        ? undefined
        : validate(data.data.previous);
    if (previous === null) return new Response(null, { status: 400 });
    if (
      selection &&
      (selection.model !== model || selection.provider !== provider)
    )
      return new Response(null, { status: 409 });
    const personal = !!data.data.account;
    if (personal === !!dates || (previous && !allowedFor(previous, personal)))
      return new Response(null, { status: 400 });
    const system = prompt(previous, personal, dashboardOnly);
    const user = JSON.stringify({ question, dates });
    if (isCli(provider)) {
      const signal = AbortSignal.any([
        request.signal,
        AbortSignal.timeout(90000),
      ]);
      if (provider === "codex" && !(await codexSignedIn(signal)))
        return new Response(null, { status: 401 });
      return streamLayout(signal, previous, (active, emit) =>
        provider === "codex"
          ? streamCodexLayout(model, system, user, active, emit)
          : streamCliLayout(provider, model, system, user, active, emit),
      );
    }
    const key = apiKey(profile, provider);
    if (!key) return new Response(null, { status: 401 });
    return await apiLayout(
      provider,
      key,
      model,
      system,
      user,
      AbortSignal.any([request.signal, AbortSignal.timeout(45000)]),
      previous,
    );
  } catch {
    return new Response(null, { status: 502 });
  }
}
