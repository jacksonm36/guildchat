import { decodeBase64 } from "./nacl";

/** SHA-256 fingerprint of an X25519 public key (hex). Works in browser and Node. */
export async function publicKeyFingerprint(publicKeyB64: string): Promise<string> {
  const bytes = decodeBase64(publicKeyB64.trim());
  const hash = await crypto.subtle.digest("SHA-256", Uint8Array.from(bytes));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Display format: ABCD EFGH ... (first 8 groups). */
export function formatFingerprint(hex: string): string {
  const normalized = hex.replace(/\s/g, "").toLowerCase();
  const groups: string[] = [];
  for (let i = 0; i < normalized.length; i += 4) {
    groups.push(normalized.slice(i, i + 4));
  }
  return groups.slice(0, 8).join(" ");
}
