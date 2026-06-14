import { createVoiceJoinToken } from "@repo/server";
import { handleApiError, json, requireApiUser } from "@/lib/api";
import { enforceRateLimit } from "@/lib/rate-limit-api";

type Params = { params: Promise<{ guildId: string; channelId: string }> };

export async function POST(_request: Request, { params }: Params) {
  try {
    const { userId, session } = await requireApiUser();
    enforceRateLimit(`voice-token:${userId}`, 20, 60_000);
    const { guildId, channelId } = await params;
    const displayName = session.user?.name ?? session.user?.email ?? "User";

    const voice = await createVoiceJoinToken(
      userId,
      guildId,
      channelId,
      displayName,
    );

    return json(voice);
  } catch (error) {
    return handleApiError(error);
  }
}
