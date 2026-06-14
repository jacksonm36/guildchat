import { getGuildE2eProvisionStatus } from "@repo/server";
import { handleApiError, json, requireApiUser } from "@/lib/api";

type Params = { params: Promise<{ guildId: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    const { userId } = await requireApiUser();
    const { guildId } = await params;
    const status = await getGuildE2eProvisionStatus(userId, guildId);
    return json(status);
  } catch (error) {
    return handleApiError(error);
  }
}
