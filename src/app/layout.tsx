/* Installation metadata adapted from T3 Tools Inc., apps/web/index.html
 * and apps/web/public/manifest.webmanifest @ 0cf50e1. MIT, see LICENSE.shell. */
import type { Metadata, Viewport } from "next";
import { InstallWorker } from "../components/install-worker";
import "@fontsource-variable/inter";
import "../shell/index.css";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("http://127.0.0.1:3000"),
  title: "Daykeel — Cash flow planner",
  applicationName: "Daykeel",
  description:
    "See your balance on every date. Compare payment plans before you commit.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Daykeel", statusBarStyle: "default" },
  // Setting icons here replaces the src/app/icon.svg link, so list it again.
  // Without it Chrome requests the missing /favicon.ico.
  icons: {
    icon: { url: "/icon.svg", type: "image/svg+xml" },
    apple: "/icons/apple-touch-icon.png",
  },
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: "#000000",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body>
        {children}
        {process.env.NODE_ENV === "production" && <InstallWorker />}
      </body>
    </html>
  );
}
