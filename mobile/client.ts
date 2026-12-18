import { Capacitor, registerPlugin } from "@capacitor/core";
import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { App } from "@capacitor/app";
import { installLink, offerLink, type LinkPlugin } from "../src/lib/companion";
import { installMobileUX } from "./ux";
import { connectDevice, type NativeProvider } from "../src/lib/device";

async function shareFile(name: string, text: string) {
  if (!/^[a-z-]+\.(json|csv)$/.test(name)) throw Error("Invalid export name");
  const { uri } = await Filesystem.writeFile({
    path: "exports/" + name,
    data: text,
    encoding: Encoding.UTF8,
    directory: Directory.Cache,
    recursive: true,
  });
  await Share.share({
    title: name,
    files: [uri],
    dialogTitle: "Export from Daykeel",
  });
}

// Shared files may be read asynchronously by another app after the share
// sheet closes. Remove just our previous exports on the next cold start.
export async function connect() {
  if (!Capacitor.isNativePlatform()) throw Error("Native bridge required");
  installMobileUX();
  installLink(registerPlugin<LinkPlugin>("WhatIfLink"));
  await App.addListener("appUrlOpen", ({ url }) => offerLink(url));
  const launch = await App.getLaunchUrl();
  if (launch?.url) offerLink(launch.url);
  await Filesystem.rmdir({
    path: "exports",
    directory: Directory.Cache,
    recursive: true,
  }).catch(() => {});
  const plugin = registerPlugin<NativeProvider>("WhatIfProvider");
  return connectDevice(plugin, shareFile, localStorage);
}
