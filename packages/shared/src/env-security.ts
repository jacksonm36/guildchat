const KNOWN_WEAK_SECRETS = new Set([
  "dev-gateway-secret",
  "devkey",
  "secret",
  "change-me-generate-with-openssl-rand-hex-32",
  "change-me-gateway-jwt-secret",
  "change-me-gateway-internal-secret",
]);

function isWeakSecret(value: string | undefined): boolean {
  if (!value) return true;
  if (KNOWN_WEAK_SECRETS.has(value)) return true;
  if (value.length < 32) return true;
  return false;
}

export function isProductionMode(): boolean {
  return (
    process.env.NODE_ENV === "production" ||
    process.env.GUILDCHAT_ENV === "production"
  );
}

/** Refuse to start in production when critical secrets still use dev defaults. */
export function assertProductionSecrets(service: string): void {
  if (!isProductionMode()) return;

  const issues: string[] = [];

  if (isWeakSecret(process.env.AUTH_SECRET)) {
    issues.push(
      "AUTH_SECRET must be a random string of at least 32 characters (openssl rand -hex 32)",
    );
  }

  const gatewayJwt =
    process.env.GATEWAY_JWT_SECRET ?? process.env.AUTH_SECRET ?? "";
  if (isWeakSecret(gatewayJwt)) {
    issues.push("GATEWAY_JWT_SECRET must not use dev/default values");
  }

  const internalSecret =
    process.env.GATEWAY_INTERNAL_SECRET ??
    process.env.GATEWAY_JWT_SECRET ??
    process.env.AUTH_SECRET ??
    "";
  if (isWeakSecret(internalSecret)) {
    issues.push("GATEWAY_INTERNAL_SECRET must not use dev/default values");
  }

  const livekitSecret = process.env.LIVEKIT_API_SECRET ?? "";
  if (isWeakSecret(livekitSecret)) {
    issues.push("LIVEKIT_API_SECRET must not use dev/default values");
  }

  if (process.env.LIVEKIT_API_KEY === "devkey") {
    issues.push("LIVEKIT_API_KEY must not use the dev default (devkey)");
  }

  const dataKey = process.env.DATA_ENCRYPTION_KEY ?? "";
  if (isWeakSecret(dataKey)) {
    issues.push(
      "DATA_ENCRYPTION_KEY must be at least 32 bytes (openssl rand -base64 32) — encrypts DB fields at rest",
    );
  }

  const e2eVaultKey = process.env.E2E_VAULT_KEY ?? "";
  if (isWeakSecret(e2eVaultKey)) {
    issues.push(
      "E2E_VAULT_KEY must be at least 32 bytes (openssl rand -base64 32) — separate key for E2EE blobs",
    );
  }

  if (
    !isWeakSecret(dataKey) &&
    !isWeakSecret(e2eVaultKey) &&
    dataKey === e2eVaultKey
  ) {
    issues.push("E2E_VAULT_KEY must differ from DATA_ENCRYPTION_KEY");
  }

  if (issues.length > 0) {
    throw new Error(
      `[${service}] Production security check failed:\n- ${issues.join("\n- ")}`,
    );
  }
}
