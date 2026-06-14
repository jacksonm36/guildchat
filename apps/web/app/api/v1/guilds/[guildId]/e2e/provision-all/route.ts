import { provisionAllGuildE2eKeys } from "@repo/server";
import { handleApiError, json, requireApiUser } from "@/lib/api";

type Params = { params: Promise<{ guildId: string }> };

export async function POST(_request: Request, { params }: Params) {
  try {
    const { userId } = await requireApiUser();
    const { guildId } = await params;
    const result = await provisionAllGuildE2eKeys(userId, guildId);
    return json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
