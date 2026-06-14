import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const webRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../apps/web",
);

const candidates = [
  path.join(webRoot, "node_modules/livekit-client/dist/livekit-client.e2ee.worker.js"),
  path.join(
    webRoot,
    "../../node_modules/.pnpm/livekit-client@2.19.2_@types+dom-mediacapture-record@1.0.22/node_modules/livekit-client/dist/livekit-client.e2ee.worker.js",
  ),
];

const src = candidates.find((candidate) => fs.existsSync(candidate));
const dest = path.join(webRoot, "public/livekit-e2ee-worker.js");

if (!src) {
  console.warn("LiveKit E2EE worker not found — voice E2EE may fail until installed");
  process.exit(0);
}

fs.copyFileSync(src, dest);
console.log(`Copied LiveKit E2EE worker to ${dest}`);
