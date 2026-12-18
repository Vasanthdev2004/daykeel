// Adapted from apps/mobile/app.config.ts @ 0cf50e1 (MIT, see LICENSE.shell).
// Share the app mark with the web client. Android adaptive launchers use
// vector foreground and monochrome layers from the Android resources.
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const local = (name) => fileURLToPath(new URL("../" + name, import.meta.url));
const source = local("../public/icons/app-1024.png");
const ios = "ios/App/App/Assets.xcassets/";
const png = (path, size) =>
  sharp(source).resize(size).removeAlpha().png().toFile(local(path));
await png(ios + "AppIcon.appiconset/AppIcon-512@2x.png", 1024);
for (const scale of [1, 2, 3]) {
  const suffix = scale === 1 ? "" : "@" + scale + "x";
  await png(ios + "Splash.imageset/splash" + suffix + ".png", 112 * scale);
}
const densities = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
for (const [density, size] of Object.entries(densities)) {
  const directory = "android/app/src/main/res/mipmap-" + density + "/";
  await sharp(local("../public/icons/icon-512.png"))
    .resize(size)
    .png()
    .toFile(local(directory + "ic_launcher.png"));
  const mask = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><circle cx="50%" cy="50%" r="50%"/></svg>`,
  );
  await sharp(local("../public/icons/maskable-512.png"))
    .resize(size)
    .composite([{ input: mask, blend: "dest-in" }])
    .png()
    .toFile(local(directory + "ic_launcher_round.png"));
}
