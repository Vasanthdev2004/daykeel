import { agentInput, agentMessages } from "../../../lib/agent-protocol";
import { isCli } from "../../../lib/providers";
import { agentStream } from "../../../server/agent-stream";
import { apiLayout } from "../../../server/api-models";
import { codexSignedIn, streamCliLayout } from "../../../server/cli";
import { streamCodexLayout } from "../../../server/codex-stream";
import {
  apiKey,
  loadProfile,
  localRequest,
  readToken,
} from "../../../server/provider-store";

const error = (status: number) => new Response(null, { status });

export async function POST(request: Request) {
  if (!localRequest(request)) return error(403);
  if (
    request.headers.get("content-type")?.split(";")[0].trim() !==
    "application/json"
  )
    return error(415);
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).length > 16384) return error(413);
    const parsed = agentInput.safeParse(JSON.parse(raw));
    if (!parsed.success) return error(400);
    const profile = await loadProfile(readToken(request));
    const { provider, model } = profile.active;
    const { selection, excerpt } = parsed.data;
    if (selection.model !== model || selection.provider !== provider)
      return error(409);
    const { system, user } = agentMessages(parsed.data);
    const stream = agentStream(!!excerpt);
    const signal = AbortSignal.any([
      request.signal,
      AbortSignal.timeout(isCli(provider) ? 90000 : 45000),
    ]);
    if (isCli(provider)) {
      if (provider === "codex" && !(await codexSignedIn(signal)))
        return error(401);
      return stream(signal, (active, emit) =>
        provider === "codex"
          ? streamCodexLayout(model, system, user, active, emit, "agent")
          : streamCliLayout(
              provider,
              model,
              system,
              user,
              active,
              emit,
              "agent",
            ),
      );
    }
    const key = apiKey(profile, provider);
    if (!key) return error(401);
    return await apiLayout(
      provider,
      key,
      model,
      system,
      user,
      signal,
      undefined,
      fetch,
      stream,
    );
  } catch (e) {
    return error(e instanceof SyntaxError ? 400 : 502);
  }
}
