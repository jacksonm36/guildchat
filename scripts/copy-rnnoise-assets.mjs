import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const webRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../apps/web",
);
const pkgRoot = path.join(
  webRoot,
  "node_modules/@sapphi-red/web-noise-suppressor",
);
const destDir = path.join(webRoot, "public/rnnoise");

const files = [
  ["dist/rnnoise/workletProcessor.js", "rnnoiseWorklet.js"],
  ["dist/rnnoise.wasm", "rnnoise.wasm"],
  ["dist/rnnoise_simd.wasm", "rnnoise_simd.wasm"],
];

fs.mkdirSync(destDir, { recursive: true });

for (const [src, dest] of files) {
  fs.copyFileSync(path.join(pkgRoot, src), path.join(destDir, dest));
}

console.log(`Copied RNNoise assets to ${destDir}`);
