import {
  listAuthSessions,
  revokeAllAuthSessions,
  revokeAuthSession,
} from "@repo/server";
import { handleApiError, json, requireApiUser } from "@/lib/api";

export async function GET() {
  try {
    const { userId, authSessionId } = await requireApiUser();
    const sessions = await listAuthSessions(userId);
    return json({
      sessions: sessions.map((session) => ({
        ...session,
        current: session.id === authSessionId,
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

/** Revoke all sessions except the current one (sign out everywhere else). */
export async function DELETE() {
  try {
    const { userId, authSessionId } = await requireApiUser();
    const result = await revokeAllAuthSessions(userId, userId, {
      exceptSessionId: authSessionId,
    });
    return json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
