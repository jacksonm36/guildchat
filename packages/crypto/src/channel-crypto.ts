import {
  decodeBase64,
  encodeBase64,
  generateBoxKeyPair,
  openSealedForKeyPair,
  randomBytes,
  sealForPublicKey,
  secretboxDecrypt,
  secretboxEncrypt,
} from "./nacl";

function utf8ToBytes(value: string) {
  return new TextEncoder().encode(value);
}

function bytesToUtf8(value: Uint8Array) {
  return new TextDecoder().decode(value);
}

export const E2E_MESSAGE_VERSION = "v1";

export async function generateChannelKey() {
  return encodeBase64(randomBytes(32));
}

/** Seal a channel key for a member using their X25519 public key (server cannot decrypt). */
export async function wrapChannelKeyForUser(
  channelKeyB64: string,
  userPublicKeyB64: string,
) {
  const channelKey = decodeBase64(channelKeyB64);
  const publicKey = decodeBase64(userPublicKeyB64);
  return encodeBase64(sealForPublicKey(channelKey, publicKey));
}

export async function unwrapChannelKeyForUser(
  wrappedKeyB64: string,
  userPublicKeyB64: string,
  userPrivateKeyB64: string,
) {
  const wrapped = decodeBase64(wrappedKeyB64);
  const publicKey = decodeBase64(userPublicKeyB64);
  const privateKey = decodeBase64(userPrivateKeyB64);
  const channelKey = openSealedForKeyPair(wrapped, publicKey, privateKey);
  return encodeBase64(channelKey);
}

export async function encryptChannelMessage(channelKeyB64: string, plaintext: string) {
  const key = decodeBase64(channelKeyB64);
  const encrypted = secretboxEncrypt(utf8ToBytes(plaintext), key);
  return {
    nonce: encodeBase64(encrypted.nonce),
    ciphertext: encodeBase64(encrypted.ciphertext),
  };
}

export async function decryptChannelMessage(
  channelKeyB64: string,
  nonceB64: string,
  ciphertextB64: string,
) {
  const key = decodeBase64(channelKeyB64);
  const nonce = decodeBase64(nonceB64);
  const ciphertext = decodeBase64(ciphertextB64);
  const opened = secretboxDecrypt(ciphertext, nonce, key);
  return bytesToUtf8(opened);
}

export function serializeEncryptedPayload(payload: {
  nonce: string;
  ciphertext: string;
}) {
  return JSON.stringify(payload);
}

export function parseEncryptedPayload(raw: string) {
  const parsed = JSON.parse(raw) as { nonce?: string; ciphertext?: string };
  if (!parsed.nonce || !parsed.ciphertext) {
    throw new Error("Invalid encrypted payload");
  }
  return parsed as { nonce: string; ciphertext: string };
}

/** Shared LiveKit E2EE passphrase derived from the channel key (same for all members). */
export function voicePassphraseFromChannelKey(channelKeyB64: string) {
  return `gc-voice:${channelKeyB64}`;
}
