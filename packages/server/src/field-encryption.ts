import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const PREFIX = "enc:v1:";
const IV_LENGTH = 12;
const TAG_LENGTH = 16;
const KEY_LENGTH = 32;

let cachedKey: Buffer | null = null;

function decodeKeyMaterial(raw: string): Buffer {
  const trimmed = raw.trim();
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, "hex");
  }
  const decoded = Buffer.from(trimmed, "base64");
  if (decoded.length === KEY_LENGTH) return decoded;
  throw new Error(
    "DATA_ENCRYPTION_KEY must decode to 32 bytes (openssl rand -base64 32)",
  );
}

/** AES-256-GCM key for encrypting sensitive columns at rest (DB breach protection). */
export function getDataEncryptionKey(): Buffer {
  if (cachedKey) return cachedKey;

  const fromEnv = process.env.DATA_ENCRYPTION_KEY?.trim();
  if (fromEnv) {
    cachedKey = decodeKeyMaterial(fromEnv);
    return cachedKey;
  }

  const authSecret = process.env.AUTH_SECRET ?? "guildchat-dev-insecure-at-rest";
  cachedKey = createHash("sha256")
    .update(`guildchat-at-rest:v1:${authSecret}`)
    .digest();
  return cachedKey;
}

export function isEncryptedAtRest(value: string): boolean {
  return value.startsWith(PREFIX);
}

/** Encrypt a string for storage. Server holds the key; useless without app secrets if DB alone is stolen. */
export function encryptField(plaintext: string): string {
  const key = getDataEncryptionKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  const payload = Buffer.concat([iv, tag, encrypted]);
  return `${PREFIX}${payload.toString("base64")}`;
}

/** Decrypt a stored field, or pass through legacy plaintext-at-rest values. */
export function decryptField(stored: string): string {
  if (!isEncryptedAtRest(stored)) return stored;

  const key = getDataEncryptionKey();
  const payload = Buffer.from(stored.slice(PREFIX.length), "base64");
  if (payload.length < IV_LENGTH + TAG_LENGTH + 1) {
    throw new Error("Corrupt encrypted field");
  }

  const iv = payload.subarray(0, IV_LENGTH);
  const tag = payload.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
  const ciphertext = payload.subarray(IV_LENGTH + TAG_LENGTH);

  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString("utf8");
}

export function encryptFieldOptional(value: string | null | undefined): string | null {
  if (value == null || value === "") return null;
  return encryptField(value);
}

export function decryptFieldOptional(value: string | null | undefined): string | null {
  if (value == null || value === "") return null;
  return decryptField(value);
}
