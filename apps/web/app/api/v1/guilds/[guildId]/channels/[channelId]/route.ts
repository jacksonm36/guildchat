import { updateChannelSchema } from "@repo/shared";
import { deleteChannel, updateChannel } from "@repo/server";
import { handleApiError, json, requireApiUser } from "@/lib/api";

type Params = { params: Promise<{ guildId: string; channelId: string }> };

export async function PATCH(request: Request, { params }: Params) {
  try {
    const { userId } = await requireApiUser();
    const { guildId, channelId } = await params;
    const body = await request.json();
    const parsed = updateChannelSchema.safeParse(body);
    if (!parsed.success) {
      return json({ error: "Invalid input" }, { status: 400 });
    }

    const channel = await updateChannel(userId, guildId, channelId, parsed.data);
    return json({ channel });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(_request: Request, { params }: Params) {
  try {
    const { userId } = await requireApiUser();
    const { guildId, channelId } = await params;
    await deleteChannel(userId, guildId, channelId);
    return json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
