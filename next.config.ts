import type { NextConfig } from "next";
const config: NextConfig = {
  devIndicators: false,
  ...(process.env.WHAT_IF_DESKTOP_BUILD === "1"
    ? { output: "standalone" as const }
    : {}),
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-store" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
    ];
  },
};
export default config;
