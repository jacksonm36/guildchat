export * from "./channel-crypto";
export * from "./fingerprint";
export { decodeBase64, encodeBase64 } from "./nacl";

import {
  boxDecrypt,
  boxEncrypt,
  decodeBase64,
  generateBoxKeyPair,
  encodeBase64,
} from "./nacl";

function utf8ToBytes(value: string) {
  return new TextEncoder().encode(value);
}

function bytesToUtf8(value: Uint8Array) {
  return new TextDecoder().decode(value);
}

export async function generateIdentityKeyPair() {
  const keypair = generateBoxKeyPair();
  return {
    publicKey: encodeBase64(keypair.publicKey),
    privateKey: encodeBase64(keypair.secretKey),
  };
}

export async function encryptMessage(
  message: string,
  recipientPublicKeyB64: string,
  senderPrivateKeyB64: string,
) {
  const recipientPublicKey = decodeBase64(recipientPublicKeyB64);
  const senderPrivateKey = decodeBase64(senderPrivateKeyB64);
  const encrypted = boxEncrypt(utf8ToBytes(message), recipientPublicKey, senderPrivateKey);
  return {
    ciphertext: encodeBase64(encrypted.ciphertext),
    nonce: encodeBase64(encrypted.nonce),
  };
}

export async function decryptMessage(
  ciphertextB64: string,
  nonceB64: string,
  senderPublicKeyB64: string,
  recipientPrivateKeyB64: string,
) {
  const ciphertext = decodeBase64(ciphertextB64);
  const nonce = decodeBase64(nonceB64);
  const senderPublicKey = decodeBase64(senderPublicKeyB64);
  const recipientPrivateKey = decodeBase64(recipientPrivateKeyB64);
  const opened = boxDecrypt(ciphertext, nonce, senderPublicKey, recipientPrivateKey);
  return bytesToUtf8(opened);
}
