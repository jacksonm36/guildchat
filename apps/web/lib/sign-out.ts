import { signOut } from "next-auth/react";
import { clearAccountIdentity } from "@/lib/e2e-storage";

export async function signOutAndClearSession(options?: {
  callbackUrl?: string;
  userId?: string | null;
  authSessionId?: string | null;
}) {
  if (options?.userId) {
    await clearAccountIdentity(options.userId);
  }

  await signOut({ callbackUrl: options?.callbackUrl ?? "/login" });
}
