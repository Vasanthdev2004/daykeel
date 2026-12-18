import { desktopAccess, localHost } from "../../../server/provider-store";

// Only the desktop process can confirm it launched this server.
export function GET(request: Request) {
  const valid =
    !!process.env.WHAT_IF_LAUNCH_TOKEN &&
    localHost(request.headers.get("host")) &&
    desktopAccess(request.headers);
  return new Response(null, {
    status: valid ? 204 : 403,
    headers: { "Cache-Control": "no-store" },
  });
}
