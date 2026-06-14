import { createCipheriv, createDecipheriv, createHmac, createHash, randomBytes } from "node:crypto";
import { isProductionMode } from "@repo/shared";
import { decryptField, isEncryptedAtRest } from "./field-encryption";

const VAULT_PREFIX = "ev1:";
const IV_LENGTH = 12;
const TAG_LENGTH = 16;
const KEY_LENGTH = 32;

let cachedVaultKey: Buffer | null = null;

function decodeKeyMaterial(raw: string): Buffer {
  const trimmed = raw.trim();
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, "hex");
  }
  const decoded = Buffer.from(trimmed, "base64");
  if (decoded.length === KEY_LENGTH) return decoded;
  throw new Error(
    "E2E_VAULT_KEY must decode to 32 bytes (openssl rand -base64 32)",
  );
}

/**
 * Separate vault key for client-E2EE blobs (ciphertext, wrapped channel keys).
 * Compromise of DATA_ENCRYPTION_KEY alone must not unwrap these fields.
 */
export function getE2eVaultKey(): Buffer {
  if (cachedVaultKey) return cachedVaultKey;

  const fromEnv = process.env.E2E_VAULT_KEY?.trim();
  if (fromEnv) {
    cachedVaultKey = decodeKeyMaterial(fromEnv);
    return cachedVaultKey;
  }

  if (isProductionMode()) {
    throw new Error("E2E_VAULT_KEY is required in production");
  }

  const authSecret = process.env.AUTH_SECRET ?? "guildchat-dev-insecure-e2e-vault";
  cachedVaultKey = createHash("sha256")
    .update(`guildchat-e2e-vault:dev:${authSecret}`)
    .digest();
  return cachedVaultKey;
}

function deriveContextKey(context: string): Buffer {
  const master = getE2eVaultKey();
  return createHmac("sha256", master).update(`guildchat-e2e-vault:${context}`).digest();
}

export function isE2eVaultEncrypted(value: string): boolean {
  return value.startsWith(VAULT_PREFIX);
}

/** Per-record E2EE vault encryption (HKDF-style context binding). */
export function encryptE2eVaultField(plaintext: string, context: string): string {
  const key = deriveContextKey(context);
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  const payload = Buffer.concat([iv, tag, encrypted]);
  return `${VAULT_PREFIX}${payload.toString("base64")}`;
}

export function decryptE2eVaultField(stored: string, context: string): string {
  if (!isE2eVaultEncrypted(stored)) {
    throw new Error("Not an E2EE vault field");
  }

  const key = deriveContextKey(context);
  const payload = Buffer.from(stored.slice(VAULT_PREFIX.length), "base64");
  if (payload.length < IV_LENGTH + TAG_LENGTH + 1) {
    throw new Error("Corrupt E2EE vault field");
  }

  const iv = payload.subarray(0, IV_LENGTH);
  const tag = payload.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
  const ciphertext = payload.subarray(IV_LENGTH + TAG_LENGTH);

  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString("utf8");
}

/** Decrypt E2EE vault blob, or legacy DATA_ENCRYPTION_KEY layer, or plaintext. */
export function unwrapE2eStoredField(
  stored: string,
  context: string,
): string {
  if (isE2eVaultEncrypted(stored)) {
    return decryptE2eVaultField(stored, context);
  }
  if (isEncryptedAtRest(stored)) {
    return decryptField(stored);
  }
  return stored;
}

export function wrapE2eStoredField(plaintext: string, context: string): string {
  return encryptE2eVaultField(plaintext, context);
}

export function publicKeyFingerprint(publicKeyB64: string): string {
  const bytes = Buffer.from(publicKeyB64.trim(), "base64");
  return createHash("sha256").update(bytes).digest("hex");
}

export function encryptE2eVaultFieldOptional(
  value: string | null | undefined,
  context: string,
): string | null {
  if (value == null || value === "") return null;
  return encryptE2eVaultField(value, context);
}
