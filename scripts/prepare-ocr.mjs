import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { gunzipSync } from "node:zlib";

// Keep the OCR worker, model and cores on the same origin on every platform.
// Tesseract chooses one LSTM core at runtime to match the device's WASM support.
export async function prepareOcr(root = "public/offline") {
  const assets = join(root, "assets");
  await mkdir(assets, { recursive: true });
  for (const file of [
    "tesseract.js/dist/worker.min.js",
    "tesseract.js-core/tesseract-core-lstm.wasm.js",
    "tesseract.js-core/tesseract-core-simd-lstm.wasm.js",
    "tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js",
  ]) {
    await copyFile(join("node_modules", file), join(assets, basename(file)));
  }
  // Android's resource packager strips .gz from assets. Give the worker
  // one predictable URL and the same uncompressed bytes on every platform.
  const model = await readFile(
    "node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
  );
  await writeFile(join(assets, "eng.traineddata"), gunzipSync(model));
  const notices = [
    "Tesseract.js and tesseract.js-core",
    await readFile("node_modules/tesseract.js-core/LICENSE", "utf8"),
    await readFile(
      "node_modules/tesseract.js/dist/worker.min.js.LICENSE.txt",
      "utf8",
    ),
    "@tesseract.js-data/eng (MIT) · Balearica and contributors\nregenerator-runtime (MIT)",
    await readFile("node_modules/regenerator-runtime/LICENSE", "utf8"),
  ];
  await writeFile(join(root, "ocr-notices.txt"), notices.join("\n\n"));
}

if (import.meta.main) await prepareOcr();
