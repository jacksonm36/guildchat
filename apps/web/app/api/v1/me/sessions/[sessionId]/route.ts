import { revokeAuthSession } from "@repo/server";
import { handleApiError, json, requireApiUser } from "@/lib/api";

type Params = { params: Promise<{ sessionId: string }> };

export async function DELETE(_request: Request, { params }: Params) {
  try {
    const { userId, authSessionId } = await requireApiUser();
    const { sessionId } = await params;
    const result = await revokeAuthSession(userId, sessionId);
    return json({
      ...result,
      currentRevoked: result.sessionId === authSessionId,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
