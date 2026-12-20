// Default electron-builder globs skip node_modules under extraResources.
// Preserve Next's exact standalone dependency tree before signing on both OSes.
const { accessSync, cpSync } = require("node:fs");
const { basename, join } = require("node:path");
const noticeFiles = require("../scripts/notices.cjs");
const { listPackage } = require("@electron/asar");

module.exports = async ({ appOutDir, electronPlatformName, packager }) => {
  const resources =
    electronPlatformName === "darwin"
      ? join(
          appOutDir,
          packager.appInfo.productFilename + ".app",
          "Contents",
          "Resources",
        )
      : join(appOutDir, "resources");
  const archive = listPackage(join(resources, "app.asar")).map((name) =>
    name.replaceAll("\\", "/").replace(/^\//, ""),
  );
  const required = [...require("./package.json").build.files];
  if (packager.config.directories.output === "verification")
    required.push("check.cjs");
  for (const file of [...required, "node_modules/selfsigned/package.json"]) {
    if (!archive.includes(file))
      throw new Error("Missing desktop component " + file);
  }
  for (const file of archive) {
    if (
      !file.startsWith("node_modules/") &&
      file !== "node_modules" &&
      file !== "package.json" &&
      !required.includes(file)
    )
      throw new Error("Unexpected desktop component " + file);
  }
  const target = join(resources, "web");
  cpSync(join(__dirname, "stage"), target, { recursive: true });
  for (const file of [
    "server.js",
    "node_modules/next/dist/server/lib/start-server.js",
    ".next/BUILD_ID",
    ...noticeFiles.map((file) => "notices/" + basename(file)),
    "notices/LICENSE.qrcode.react",
    "notices/LICENSE.qrcodegen",
    "notices/LICENSE.selfsigned",
  ])
    accessSync(join(target, file));
};
