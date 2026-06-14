import { listGuildMemberPublicKeys } from "@repo/server";
import { handleApiError, json, requireApiUser } from "@/lib/api";

type Params = { params: Promise<{ guildId: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    const { userId } = await requireApiUser();
    const { guildId } = await params;
    const keys = await listGuildMemberPublicKeys(userId, guildId);
    return json({ keys });
  } catch (error) {
    return handleApiError(error);
  }
}
