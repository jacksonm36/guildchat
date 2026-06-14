/** Debounced server-side key provisioning — avoids duplicate POST storms. */
let provisionInFlight: Promise<void> | null = null;
let lastProvisionAt = 0;
const MIN_PROVISION_INTERVAL_MS = 15_000;

export function requestE2eKeyProvision(force = false): Promise<void> {
  const now = Date.now();
  if (
    !force &&
    provisionInFlight === null &&
    now - lastProvisionAt < MIN_PROVISION_INTERVAL_MS
  ) {
    return Promise.resolve();
  }

  if (!provisionInFlight) {
    provisionInFlight = fetch("/api/v1/me/e2e/provision-keys", { method: "POST" })
      .catch(() => undefined)
      .then(() => {
        lastProvisionAt = Date.now();
      })
      .finally(() => {
        provisionInFlight = null;
      });
  }

  return provisionInFlight;
}

export function resetE2eProvisionThrottle() {
  lastProvisionAt = 0;
  provisionInFlight = null;
}
