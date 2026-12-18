import type { ProviderState } from "@/lib/providers";
import type { DeviceTransport } from "@/lib/transport";

// An offline launch never reuses the server-rendered page or a saved provider.
export async function connect(): Promise<{
  state: ProviderState;
  transport?: DeviceTransport;
}> {
  return {
    state: {
      platform: "offline",
      local: false,
      terminal: false,
      keys: {},
      models: {},
      active: { provider: "openai", model: "Offline" },
    },
    transport: {
      async request() {
        return Response.json(
          { error: "Reconnect to the local app." },
          { status: 503 },
        );
      },
    },
  };
}
