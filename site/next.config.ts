import path from "node:path";
import type { NextConfig } from "next";

// A static export: `npm run build` writes the page to out/ (out/index.html), which the
// taste-skill checks open with --root out. The kit (public/assets) is served as plain files.
const nextConfig: NextConfig = {
  output: "export",
  images: { unoptimized: true },
  trailingSlash: false,
  poweredByHeader: false,
  turbopack: { root: path.join(__dirname) },
};

export default nextConfig;
