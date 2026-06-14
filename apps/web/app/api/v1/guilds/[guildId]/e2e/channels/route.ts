import { listGuildE2eChannels } from "@repo/server";
import { handleApiError, json, requireApiUser } from "@/lib/api";

type Params = { params: Promise<{ guildId: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    const { userId } = await requireApiUser();
    const { guildId } = await params;
    const channels = await listGuildE2eChannels(userId, guildId);
    return json({ channels });
  } catch (error) {
    return handleApiError(error);
  }
}
