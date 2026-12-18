import { cookies, headers } from "next/headers";
import WorkspaceApp from "../components/workspace";
import {
  cookieName,
  defaultProfile,
  loadProfile,
  localHost,
  publicState,
} from "../server/provider-store";
export const dynamic = "force-dynamic";
export default async function Page() {
  const local = localHost((await headers()).get("host"));
  const token = local ? (await cookies()).get(cookieName)?.value : undefined;
  const profile = await loadProfile(token).catch(() => defaultProfile());
  return <WorkspaceApp initialProviders={publicState(profile, local)} />;
}
