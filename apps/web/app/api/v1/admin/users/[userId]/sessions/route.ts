import {
  assertPlatformAdmin,
  listAuthSessions,
  revokeAllAuthSessions,
} from "@repo/server";
import { handleApiError, json, requireApiUser } from "@/lib/api";

type Params = { params: Promise<{ userId: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    const { userId: adminId } = await requireApiUser();
    const { userId: targetUserId } = await params;
    await assertPlatformAdmin(adminId);

    const sessions = await listAuthSessions(targetUserId);
    return json({ sessions });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(_request: Request, { params }: Params) {
  try {
    const { userId: adminId } = await requireApiUser();
    const { userId: targetUserId } = await params;
    const result = await revokeAllAuthSessions(adminId, targetUserId, { asAdmin: true });
    return json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
