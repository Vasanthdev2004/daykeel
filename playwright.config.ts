import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";
const chromeInstalled =
  process.platform === "win32" &&
  existsSync("C:/Program Files/Google/Chrome/Application/chrome.exe");
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:3089",
    channel: process.env.PW_CHANNEL ?? (chromeInstalled ? "chrome" : undefined),
    viewport: { width: 1440, height: 900 },
    // Daykeel opens on Today. These tests start on the plan; tests/today.spec.ts
    // clears this to check the first screen.
    storageState: {
      cookies: [],
      origins: [
        {
          origin: "http://127.0.0.1:3089",
          localStorage: [{ name: "daykeel.start-view.v1", value: "plan" }],
        },
      ],
    },
  },
  webServer: {
    command: "npm run dev -- --port 3089",
    url: "http://127.0.0.1:3089",
    reuseExistingServer: true,
    env: { OPENAI_API_KEY: "" },
  },
});
