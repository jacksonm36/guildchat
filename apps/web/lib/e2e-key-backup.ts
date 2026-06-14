import { decodeBase64, encodeBase64, publicKeyFingerprint } from "@repo/crypto";
import type { StoredIdentity } from "./e2e-storage";

export const IDENTITY_BACKUP_VERSION = 3;
export const IDENTITY_BACKUP_HEADER = "GUILDCHAT-E2EE-BACKUP-v3";
export const IDENTITY_BACKUP_KDF = "PBKDF2-SHA256" as const;
export const IDENTITY_BACKUP_ITERATIONS = 310_000;

/** Decrypted payload — never written to disk in plaintext. */
export type IdentityKeyBackupPayload = {
  exportedAt: string;
  userId: string;
  username?: string;
  deviceId: string;
  publicKey: string;
  privateKey: string;
  fingerprint: string;
};

/** @deprecated Legacy v2 format exposed metadata in plain JSON. */
export type IdentityKeyBackupV2 = {
  version: 2;
  exportedAt: string;
  userId: string;
  username?: string;
  deviceId: string;
  publicKey: string;
  fingerprint: string;
  kdf: "PBKDF2-SHA256";
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
};

async function deriveBackupKey(passphrase: string, salt: Uint8Array, iterations: number) {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );

  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: Uint8Array.from(salt), iterations, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

function packEnvelope(salt: Uint8Array, iv: Uint8Array, ciphertext: Uint8Array) {
  const packed = new Uint8Array(salt.length + iv.length + ciphertext.length);
  packed.set(salt, 0);
  packed.set(iv, salt.length);
  packed.set(ciphertext, salt.length + iv.length);
  return encodeBase64(packed);
}

function unpackEnvelope(encoded: string) {
  const packed = Uint8Array.from(decodeBase64(encoded.trim()));
  if (packed.length < 16 + 12 + 16 + 1) {
    throw new Error("Invalid backup envelope");
  }
  return {
    salt: packed.subarray(0, 16),
    iv: packed.subarray(16, 28),
    ciphertext: packed.subarray(28),
  };
}

/** Create an opaque passphrase-protected backup (no readable metadata on disk). */
export async function createIdentityKeyBackup(
  userId: string,
  identity: StoredIdentity,
  passphrase: string,
  username?: string,
): Promise<string> {
  const trimmed = passphrase.trim();
  if (trimmed.length < 8) {
    throw new Error("Passphrase must be at least 8 characters");
  }

  const payload: IdentityKeyBackupPayload = {
    exportedAt: new Date().toISOString(),
    userId,
    username,
    deviceId: identity.deviceId,
    publicKey: identity.publicKey,
    privateKey: identity.privateKey,
    fingerprint: await publicKeyFingerprint(identity.publicKey),
  };

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveBackupKey(trimmed, salt, IDENTITY_BACKUP_ITERATIONS);
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: Uint8Array.from(iv) },
    key,
    new TextEncoder().encode(JSON.stringify(payload)),
  );

  const envelope = packEnvelope(salt, iv, new Uint8Array(encrypted));
  return `${IDENTITY_BACKUP_HEADER}\n${envelope}\n`;
}

export function downloadIdentityKeyBackup(
  backupContents: string,
  username?: string,
  exportedAt = new Date().toISOString(),
) {
  const date = exportedAt.slice(0, 10);
  const slug = username?.replace(/[^a-zA-Z0-9_-]+/g, "-").toLowerCase() || "account";
  const blob = new Blob([backupContents], { type: "application/octet-stream" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `guildchat-${slug}-e2ee-backup-${date}.e2ee-backup`;
  anchor.click();
  URL.revokeObjectURL(url);
}

async function decryptPayload(
  passphrase: string,
  salt: Uint8Array,
  iv: Uint8Array,
  ciphertext: Uint8Array,
): Promise<IdentityKeyBackupPayload> {
  const key = await deriveBackupKey(passphrase.trim(), salt, IDENTITY_BACKUP_ITERATIONS);
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: Uint8Array.from(iv) },
    key,
    Uint8Array.from(ciphertext),
  );
  return JSON.parse(new TextDecoder().decode(plaintext)) as IdentityKeyBackupPayload;
}

/** Restore identity from v3 opaque backup text or legacy v2 JSON. */
export async function parseIdentityKeyBackupFile(
  contents: string,
  passphrase: string,
): Promise<IdentityKeyBackupPayload> {
  const trimmed = contents.trim();

  if (trimmed.startsWith("{")) {
    const legacy = JSON.parse(trimmed) as IdentityKeyBackupV2;
    if (legacy.version !== 2) {
      throw new Error("Unsupported backup version");
    }
    const key = await deriveBackupKey(
      passphrase,
      Uint8Array.from(decodeBase64(legacy.salt)),
      legacy.iterations,
    );
    const privateKeyBytes = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: Uint8Array.from(decodeBase64(legacy.iv)) },
      key,
      Uint8Array.from(decodeBase64(legacy.ciphertext)),
    );
    return {
      exportedAt: legacy.exportedAt,
      userId: legacy.userId,
      username: legacy.username,
      deviceId: legacy.deviceId,
      publicKey: legacy.publicKey,
      privateKey: encodeBase64(new Uint8Array(privateKeyBytes)),
      fingerprint: legacy.fingerprint,
    };
  }

  const lines = trimmed.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines[0] !== IDENTITY_BACKUP_HEADER || !lines[1]) {
    throw new Error("Unrecognized backup file format");
  }

  const { salt, iv, ciphertext } = unpackEnvelope(lines[1]);
  return decryptPayload(passphrase, salt, iv, ciphertext);
}
