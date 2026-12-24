// Characters that read unambiguously when an admin passes a password on by phone or chat
// (no 0/O, 1/l/I).
const ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** A random password for a new or reset customer account. */
export function generatePassword(length = 10): string {
  const bytes = new Uint32Array(length);
  globalThis.crypto.getRandomValues(bytes);
  let out = "";
  for (const b of bytes) out += ALPHABET[b % ALPHABET.length];
  return out;
}

export const MIN_PASSWORD_LENGTH = 8;
