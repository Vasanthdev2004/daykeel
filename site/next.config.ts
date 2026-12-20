import path from "node:path";
import type { NextConfig } from "next";

// A static export: `npm run build` writes the page to out/ (out/index.html), which the
// taste-skill checks open with --root out. The kit (public/assets) is served as plain files.
const nextConfig: NextConfig = {
  // Static hosts resolve /try/ to its directory index. Match that in next dev.
  ...(process.env.NODE_ENV === "development"
    ? { rewrites: async () => [{ source: "/try", destination: "/try/index.html" }] }
    : { output: "export" }),
  images: { unoptimized: true },
  trailingSlash: false,
  poweredByHeader: false,
  turbopack: { root: path.join(__dirname) },
};

export default nextConfig;
