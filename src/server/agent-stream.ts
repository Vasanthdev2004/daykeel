import { agentLimit, parseAgentReply } from "../lib/agent-protocol";
import { validatedStream, type TextStream } from "./layout-stream";

export function agentStream(analysis: boolean): TextStream {
  return (signal, produce) =>
    validatedStream(
      signal,
      produce,
      agentLimit,
      (raw) => !!parseAgentReply(raw, analysis),
    );
}
