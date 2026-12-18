import { z } from "zod";
import {
  apiIds,
  cliIds,
  isCli,
  providerIds,
  validModel,
} from "../../../lib/providers";
import {
  apiKey,
  cookieName,
  defaultSelection,
  loadProfile,
  localRequest,
  publicState,
  readToken,
  saveProfile,
} from "../../../server/provider-store";
import { cliStatus, launchLogin } from "../../../server/cli";
import { chatGptLogin } from "../../../server/codex-login";
import { listModels } from "../../../server/api-models";

const key = z
  .string()
  .trim()
  .min(1)
  .max(4096)
  .regex(/^[!-~]+$/);
const actions = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("status"), provider: z.enum(cliIds) }),
  z.strictObject({ action: z.literal("login"), provider: z.enum(cliIds) }),
  z.strictObject({
    action: z.literal("models"),
    provider: z.enum(apiIds),
    key: key.optional(),
  }),
  z.strictObject({ action: z.literal("remove"), provider: z.enum(apiIds) }),
  z.strictObject({
    action: z.literal("select"),
    provider: z.enum(providerIds),
    model: z.string().max(150),
    key: key.optional(),
  }),
]);
const noStore = { "Cache-Control": "no-store" };
function fail(message: string, status = 400) {
  return Response.json({ error: message }, { status, headers: noStore });
}
export async function POST(request: Request) {
  if (!localRequest(request))
    return fail("Open Daykeel on localhost to manage providers.", 403);
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    return fail("Expected JSON.", 415);
  if (Number(request.headers.get("content-length")) > 8192)
    return fail("Request too large.", 413);
  const parsed = actions.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Check the provider, model ID and key.");
  const data = parsed.data;
  try {
    if (data.action === "status") {
      return Response.json(await cliStatus(data.provider), {
        headers: noStore,
      });
    }
    if (data.action === "login") {
      if (data.provider === "codex") return chatGptLogin(request);
      await launchLogin(data.provider);
      return Response.json({ launched: true }, { headers: noStore });
    }
    const token = readToken(request);
    const profile = await loadProfile(token);
    const { provider } = data;
    if (data.action === "models") {
      const k = data.key ?? apiKey(profile, data.provider);
      if (!k) return fail("Enter an API key first.");
      const models = await listModels(data.provider, k, request.signal);
      if (!models?.length)
        return fail(
          "Couldn’t load models. Check the key or enter a model ID manually.",
          502,
        );
      return Response.json({ models }, { headers: noStore });
    }
    if (data.action === "remove") {
      delete profile.keys[data.provider];
      if (profile.active.provider === provider)
        profile.active = defaultSelection(profile.models);
    } else {
      if (!validModel(data.model)) return fail("Enter a valid model ID.");
      if (isCli(provider)) {
        if (data.key) return fail("Use the CLI to sign in.");
        const status = await cliStatus(provider);
        if (!status.connected)
          return fail("Sign in and check your connection first.");
        if (provider === "opencode" && !status.models.includes(data.model))
          return fail("Choose a model from a connected OpenCode provider.");
      } else {
        if (data.key) profile.keys[provider] = data.key;
        if (!apiKey(profile, provider)) return fail("Enter an API key first.");
      }
      profile.models[provider] = data.model;
      profile.active = { provider, model: data.model };
    }
    const next = await saveProfile(profile, token);
    const secure = request.headers.get("origin")?.startsWith("https:")
      ? "; Secure"
      : "";
    return Response.json(publicState(profile, true), {
      headers: {
        ...noStore,
        "Set-Cookie":
          cookieName +
          "=" +
          next +
          "; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000" +
          secure,
      },
    });
  } catch {
    return fail(
      data.action === "login"
        ? "Couldn’t start sign-in. Run the command in your terminal."
        : data.action === "status"
          ? "Couldn’t read the CLI status. Check the installation and try again."
          : "Couldn’t update provider settings. Check the connection and try again.",
      502,
    );
  }
}
