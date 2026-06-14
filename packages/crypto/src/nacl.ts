import nacl from "tweetnacl";
import { decodeBase64, encodeBase64 } from "tweetnacl-util";

export { decodeBase64, encodeBase64 };

function utf8ToBytes(value: string) {
  return new TextEncoder().encode(value);
}

function bytesToUtf8(value: Uint8Array) {
  return new TextDecoder().decode(value);
}

export function randomBytes(length: number) {
  return nacl.randomBytes(length);
}

export function generateBoxKeyPair() {
  return nacl.box.keyPair();
}

/** Anonymous sealed box: ephemeral public key + nonce + box ciphertext. */
export function sealForPublicKey(message: Uint8Array, recipientPublicKey: Uint8Array) {
  const ephemeral = nacl.box.keyPair();
  const nonce = nacl.randomBytes(nacl.box.nonceLength);
  const boxed = nacl.box(message, nonce, recipientPublicKey, ephemeral.secretKey);
  if (!boxed) throw new Error("Failed to seal message");

  const sealed = new Uint8Array(
    ephemeral.publicKey.length + nonce.length + boxed.length,
  );
  sealed.set(ephemeral.publicKey, 0);
  sealed.set(nonce, ephemeral.publicKey.length);
  sealed.set(boxed, ephemeral.publicKey.length + nonce.length);
  return sealed;
}

export function openSealedForKeyPair(
  sealed: Uint8Array,
  publicKey: Uint8Array,
  secretKey: Uint8Array,
) {
  const ephemeralPublicKey = sealed.slice(0, nacl.box.publicKeyLength);
  const nonce = sealed.slice(
    nacl.box.publicKeyLength,
    nacl.box.publicKeyLength + nacl.box.nonceLength,
  );
  const boxed = sealed.slice(nacl.box.publicKeyLength + nacl.box.nonceLength);
  const opened = nacl.box.open(boxed, nonce, ephemeralPublicKey, secretKey);
  if (!opened) throw new Error("Failed to open sealed message");
  return opened;
}

export function secretboxEncrypt(message: Uint8Array, key: Uint8Array) {
  const nonce = nacl.randomBytes(nacl.secretbox.nonceLength);
  const ciphertext = nacl.secretbox(message, nonce, key);
  if (!ciphertext) throw new Error("Failed to encrypt message");
  return { nonce, ciphertext };
}

export function secretboxDecrypt(
  ciphertext: Uint8Array,
  nonce: Uint8Array,
  key: Uint8Array,
) {
  const opened = nacl.secretbox.open(ciphertext, nonce, key);
  if (!opened) throw new Error("Failed to decrypt message");
  return opened;
}

export function boxEncrypt(
  message: Uint8Array,
  theirPublicKey: Uint8Array,
  mySecretKey: Uint8Array,
) {
  const nonce = nacl.randomBytes(nacl.box.nonceLength);
  const ciphertext = nacl.box(message, nonce, theirPublicKey, mySecretKey);
  if (!ciphertext) throw new Error("Failed to encrypt box message");
  return { nonce, ciphertext };
}

export function boxDecrypt(
  ciphertext: Uint8Array,
  nonce: Uint8Array,
  theirPublicKey: Uint8Array,
  mySecretKey: Uint8Array,
) {
  const opened = nacl.box.open(ciphertext, nonce, theirPublicKey, mySecretKey);
  if (!opened) throw new Error("Failed to decrypt box message");
  return opened;
}
