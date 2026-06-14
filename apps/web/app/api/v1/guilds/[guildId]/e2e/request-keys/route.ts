import { requestE2eKeyShare } from "@repo/server";
import { handleApiError, json, requireApiUser } from "@/lib/api";

export async function POST(
  _request: Request,
  context: { params: Promise<{ guildId: string }> },
) {
  try {
    const { userId } = await requireApiUser();
    const { guildId } = await context.params;
    await requestE2eKeyShare(userId, guildId);
    return json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
