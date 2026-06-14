import { joinGuild } from "@repo/server";
import { handleApiError, json, requireApiUser } from "@/lib/api";

type Params = { params: Promise<{ guildId: string }> };

export async function POST(_request: Request, { params }: Params) {
  try {
    const { userId } = await requireApiUser();
    const { guildId } = await params;
    const result = await joinGuild(userId, guildId);
    return json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
