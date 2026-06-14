/** Strip control chars and bidi overrides that can spoof display or break parsers. */
const UNSAFE_DISPLAY =
  /[\x00-\x08\x0b\x0c\x0e-\x1f\u200b-\u200f\u202a-\u202e\u2066-\u2069<>]/;

export function sanitizePlainText(input: string): string {
  return input.normalize("NFKC").replace(UNSAFE_DISPLAY, "");
}

export function isSafeDisplayText(input: string): boolean {
  return sanitizePlainText(input) === input && input.trim().length > 0;
}
