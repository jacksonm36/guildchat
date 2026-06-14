import { checkRateLimit } from "@repo/shared";
import { TooManyRequestsError } from "@repo/server";

export function enforceRateLimit(
  key: string,
  maxAttempts: number,
  windowMs: number,
): void {
  const result = checkRateLimit(key, maxAttempts, windowMs);
  if (!result.allowed) {
    throw new TooManyRequestsError(result.retryAfterMs);
  }
}
