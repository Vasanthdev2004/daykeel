import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const cwd = fileURLToPath(new URL("../android/", import.meta.url));
const windows = process.platform === "win32";
const args = windows ? ["/d", "/c", ".\\gradlew.bat"] : ["./gradlew"];
execFileSync(
  windows ? process.env.ComSpec || "cmd.exe" : "sh",
  [...args, ":app:assembleDebug"],
  {
    cwd,
    stdio: "inherit",
  },
);
