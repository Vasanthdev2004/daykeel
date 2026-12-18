import { z } from "zod";
import {
  apiIds,
  cliIds,
  isCli,
  providerIds,
  validModel,
  type ModelInfo,
} from "../../../lib/providers";
import {
  apiKey,
  changeProfile,
  cookieName,
  defaultSelection,
  dropCatalog,
  holdCatalog,
  loadProfile,
  localRequest,
  publicState,
  readToken,
  saveCatalog,
  saveProfile,
  takeCatalog,
} from "../../../server/provider-store";
import { cliStatus, launchLogin } from "../../../server/cli";
import { chatGptLogin } from "../../../server/codex-login";
import { listCatalog } from "../../../server/api-models";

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
    const { provider } = data;
    let listed: { models: string[]; catalog: ModelInfo[] } | undefined;
    let listedKey = "";
    // Provider requests finish before the profile is read for the change, so
    // a selection, key or removal saved meanwhile is never undone.
    if (data.action === "models") {
      listedKey =
        data.key ?? apiKey(await loadProfile(token), data.provider) ?? "";
      if (!listedKey) return fail("Enter an API key first.");
      const catalog = await listCatalog(
        data.provider,
        listedKey,
        request.signal,
      );
      if (!catalog?.length)
        return fail(
          "Couldn’t load models. Check the key or enter a model ID manually.",
          502,
        );
      listed = { models: catalog.map((m) => m.id), catalog };
    } else if (data.action === "select") {
      if (!validModel(data.model)) return fail("Enter a valid model ID.");
      if (isCli(provider)) {
        if (data.key) return fail("Use the CLI to sign in.");
        const status = await cliStatus(provider);
        if (!status.connected)
          return fail("Sign in and check your connection first.");
        if (provider === "opencode" && !status.models.includes(data.model))
          return fail("Choose a model from a connected OpenCode provider.");
      }
    }
    return await changeProfile(token, async () => {
      const profile = await loadProfile(token);
      if (listed && data.action === "models") {
        // A key that is not saved stays out of the profile. Its list waits in
        // memory until the key is saved, so the picker never asks the provider.
        if (apiKey(profile, data.provider) !== listedKey) {
          holdCatalog(data.provider, listedKey, listed.catalog);
          return Response.json(listed, { headers: noStore });
        }
        saveCatalog(profile, data.provider, listedKey, listed.catalog);
      } else if (data.action === "remove") {
        delete profile.keys[data.provider];
        dropCatalog(profile, data.provider);
        if (profile.active.provider === provider)
          profile.active = defaultSelection(profile.models);
      } else if (data.action === "select") {
        if (!isCli(provider)) {
          if (data.key) {
            const held = takeCatalog(provider, data.key);
            if (held) saveCatalog(profile, provider, data.key, held);
            else dropCatalog(profile, provider, data.key);
            profile.keys[provider] = data.key;
          }
          if (!apiKey(profile, provider))
            return fail("Enter an API key first.");
        }
        profile.models[provider] = data.model;
        profile.active = { provider, model: data.model };
      }
      const next = await saveProfile(profile, token);
      const secure = request.headers.get("origin")?.startsWith("https:")
        ? "; Secure"
        : "";
      const state = publicState(profile, true);
      return Response.json(listed ? { ...listed, state } : state, {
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
