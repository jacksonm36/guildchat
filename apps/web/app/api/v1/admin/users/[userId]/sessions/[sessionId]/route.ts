import { revokeAuthSession } from "@repo/server";
import { handleApiError, json, requireApiUser } from "@/lib/api";

type Params = { params: Promise<{ userId: string; sessionId: string }> };

export async function DELETE(_request: Request, { params }: Params) {
  try {
    const { userId: adminId } = await requireApiUser();
    const { sessionId } = await params;
    const result = await revokeAuthSession(adminId, sessionId, { asAdmin: true });
    return json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
