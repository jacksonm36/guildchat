let worker: Worker | null = null;

function workerScriptUrl(): string | URL {
  const path = "/livekit-e2ee-worker.js";
  if (typeof window === "undefined") return path;

  const factory = window.trustedTypes;
  const policy = factory?.getExposedPolicy?.("guildchat-default");
  if (policy) {
    return policy.createScriptURL(path) as unknown as URL;
  }
  return path;
}

export function getLiveKitE2EEWorker(): Worker {
  if (typeof window === "undefined") {
    throw new Error("E2EE worker is browser-only");
  }
  if (!worker) {
    worker = new Worker(workerScriptUrl());
  }
  return worker;
}
