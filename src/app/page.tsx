import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import LedgerEditor from "../components/ledger-editor";
import {
  cookieName,
  defaultProfile,
  desktopAccess,
  loadProfile,
  localHost,
  publicState,
} from "../server/provider-store";
export const dynamic = "force-dynamic";
// Installed copies can run on a different port from the development server.
export async function generateMetadata() {
  const host = (await headers()).get("host");
  if (!host || !localHost(host)) return {};
  const port = host.match(/:(\d+)$/)?.[1];
  if (port && Number(port) > 65535) return {};
  return { metadataBase: new URL("http://" + host) };
}

export default async function Page() {
  const requestHeaders = await headers();
  if (!desktopAccess(requestHeaders)) notFound();
  const local = localHost(requestHeaders.get("host"));
  const token = local ? (await cookies()).get(cookieName)?.value : undefined;
  const profile = await loadProfile(token).catch(() => defaultProfile());
  return <LedgerEditor initialProviders={publicState(profile, local)} />;
}
