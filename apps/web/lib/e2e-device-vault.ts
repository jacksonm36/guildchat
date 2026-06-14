/**
 * Account-bound identity vault — one encryption identity per user account.
 * Private keys are synced to the server (encrypted at rest) and cached locally.
 */

import { decodeBase64, encodeBase64 } from "@repo/crypto";

const DB_NAME = "guildchat-e2e-vault";
const DB_VERSION = 1;
const MASTER_KEY_ID = "device-master-v1";
const PINNED_KEYS_ID = "pinned-public-keys-v1";

const LEGACY_IDENTITY_KEY = "guildchat-e2e-identity-v1";
const LEGACY_DEVICE_ID_RECORD_ID = "device-id-v1";
const LEGACY_IDENTITY_RECORD_ID = "identity-v2";

export const ACCOUNT_E2E_DEVICE_ID = "account";

export type StoredIdentity = {
  deviceId: string;
  publicKey: string;
  privateKey: string;
};

export type PinnedPublicKeys = Record<string, string>;

type IdentityRecord = {
  id: string;
  version: 4;
  userId: string;
  deviceId: string;
  publicKey: string;
  iv: string;
  ciphertext: string;
};

type LegacyIdentityRecord = {
  id: string;
  version: 3;
  userId: string;
  authSessionId: string;
  deviceId: string;
  publicKey: string;
  iv: string;
  ciphertext: string;
};

function identityRecordKey(userId: string) {
  return `identity:${userId}`;
}

function legacyIdentityRecordKey(userId: string, authSessionId: string) {
  return `identity:${userId}:${authSessionId}`;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB open failed"));
    request.onsuccess = () => resolve(request.result);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("keys")) {
        db.createObjectStore("keys");
      }
      if (!db.objectStoreNames.contains("records")) {
        db.createObjectStore("records");
      }
    };
  });
}

async function idbGet<T>(store: string, key: string): Promise<T | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readonly");
    const request = tx.objectStore(store).get(key);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB get failed"));
    request.onsuccess = () => resolve(request.result as T | undefined);
  });
}

async function idbSet(store: string, key: string, value: unknown): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    tx.objectStore(store).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB put failed"));
  });
}

async function idbDelete(store: string, key: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    tx.objectStore(store).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB delete failed"));
  });
}

async function getOrCreateMasterKey(): Promise<CryptoKey> {
  const existing = await idbGet<CryptoKey>("keys", MASTER_KEY_ID);
  if (existing) return existing;

  const key = await crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  await idbSet("keys", MASTER_KEY_ID, key);
  return key;
}

async function encryptBytes(masterKey: CryptoKey, plaintext: Uint8Array) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: Uint8Array.from(iv) },
    masterKey,
    Uint8Array.from(plaintext),
  );
  return { iv: encodeBase64(iv), ciphertext: encodeBase64(new Uint8Array(ciphertext)) };
}

async function decryptBytes(masterKey: CryptoKey, ivB64: string, ciphertextB64: string) {
  const iv = Uint8Array.from(decodeBase64(ivB64));
  const ciphertext = Uint8Array.from(decodeBase64(ciphertextB64));
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: Uint8Array.from(iv) },
    masterKey,
    ciphertext,
  );
  return new Uint8Array(plaintext);
}

/** Stable device id for the account-bound encryption identity. */
export function accountIdentityDeviceId() {
  return ACCOUNT_E2E_DEVICE_ID;
}

/** @deprecated Use accountIdentityDeviceId() — kept for older call sites during migration. */
export function sessionDeviceId(_authSessionId: string) {
  return ACCOUNT_E2E_DEVICE_ID;
}

async function readLegacyIdentity(
  userId: string,
  authSessionId?: string,
): Promise<StoredIdentity | null> {
  if (authSessionId) {
    const sessionRecord = await idbGet<LegacyIdentityRecord>(
      "records",
      legacyIdentityRecordKey(userId, authSessionId),
    );
    if (sessionRecord?.version === 3 && sessionRecord.userId === userId) {
      const masterKey = await getOrCreateMasterKey();
      const privateKeyBytes = await decryptBytes(
        masterKey,
        sessionRecord.iv,
        sessionRecord.ciphertext,
      );
      return {
        deviceId: ACCOUNT_E2E_DEVICE_ID,
        publicKey: sessionRecord.publicKey,
        privateKey: encodeBase64(privateKeyBytes),
      };
    }
  }

  return null;
}

export async function loadStoredIdentity(
  userId: string,
  authSessionId?: string,
): Promise<StoredIdentity | null> {
  if (typeof window === "undefined" || !userId) return null;

  const record = await idbGet<IdentityRecord>("records", identityRecordKey(userId));
  if (record?.version === 4 && record.userId === userId) {
    const masterKey = await getOrCreateMasterKey();
    const privateKeyBytes = await decryptBytes(masterKey, record.iv, record.ciphertext);
    return {
      deviceId: record.deviceId,
      publicKey: record.publicKey,
      privateKey: encodeBase64(privateKeyBytes),
    };
  }

  return readLegacyIdentity(userId, authSessionId);
}

export async function saveStoredIdentity(
  userId: string,
  identity: StoredIdentity,
): Promise<void> {
  if (typeof window === "undefined") return;

  const masterKey = await getOrCreateMasterKey();
  const privateKeyBytes = decodeBase64(identity.privateKey);
  const { iv, ciphertext } = await encryptBytes(masterKey, privateKeyBytes);

  const record: IdentityRecord = {
    id: identityRecordKey(userId),
    version: 4,
    userId,
    deviceId: identity.deviceId,
    publicKey: identity.publicKey,
    iv,
    ciphertext,
  };

  await idbSet("records", identityRecordKey(userId), record);
}

export async function clearAccountIdentity(userId: string): Promise<void> {
  if (typeof window === "undefined" || !userId) return;
  await idbDelete("records", identityRecordKey(userId));
}

/** @deprecated Use clearAccountIdentity(userId). */
export async function clearSessionIdentity(userId: string, authSessionId?: string): Promise<void> {
  await clearAccountIdentity(userId);
  if (authSessionId) {
    await idbDelete("records", legacyIdentityRecordKey(userId, authSessionId));
  }
}

/** Remove legacy global identity records from older builds. */
export async function clearLegacyStoredIdentity(): Promise<void> {
  if (typeof window === "undefined") return;
  await idbDelete("records", LEGACY_IDENTITY_RECORD_ID);
  await idbDelete("records", LEGACY_DEVICE_ID_RECORD_ID);
  localStorage.removeItem(LEGACY_IDENTITY_KEY);
  localStorage.removeItem("guildchat-e2e-device-id");
}

export async function clearStoredIdentity(): Promise<void> {
  await clearLegacyStoredIdentity();
}

export async function loadPinnedPublicKeys(): Promise<PinnedPublicKeys> {
  if (typeof window === "undefined") return {};
  const masterKey = await getOrCreateMasterKey();
  const packed = await idbGet<{ iv: string; ciphertext: string }>("records", PINNED_KEYS_ID);
  if (!packed) return {};

  const bytes = await decryptBytes(masterKey, packed.iv, packed.ciphertext);
  return JSON.parse(new TextDecoder().decode(bytes)) as PinnedPublicKeys;
}

export async function savePinnedPublicKeys(pins: PinnedPublicKeys): Promise<void> {
  if (typeof window === "undefined") return;
  const masterKey = await getOrCreateMasterKey();
  const { iv, ciphertext } = await encryptBytes(
    masterKey,
    new TextEncoder().encode(JSON.stringify(pins)),
  );
  await idbSet("records", PINNED_KEYS_ID, { iv, ciphertext });
}

export async function pinPublicKey(
  userId: string,
  fingerprint: string,
  deviceId?: string,
): Promise<void> {
  const pins = await loadPinnedPublicKeys();
  pins[deviceId ? `${userId}:${deviceId}` : userId] = fingerprint.toLowerCase();
  await savePinnedPublicKeys(pins);
}

export async function verifyPinnedPublicKey(
  userId: string,
  fingerprint: string,
  deviceId?: string,
): Promise<"trusted" | "new" | "changed"> {
  const pins = await loadPinnedPublicKeys();
  const normalized = fingerprint.toLowerCase();

  if (deviceId) {
    const sessionPin = pins[`${userId}:${deviceId}`];
    if (!sessionPin) return "new";
    return sessionPin === normalized ? "trusted" : "changed";
  }

  const existing = pins[userId];
  if (!existing) return "new";
  return existing === normalized ? "trusted" : "changed";
}

/** Wipe in-memory channel keys when leaving the page (not on tab hide — devtools triggers that). */
export function registerChannelKeyMemoryGuard(clear: () => void) {
  if (typeof window === "undefined") return;
  window.addEventListener("pagehide", () => {
    clear();
  });
}
