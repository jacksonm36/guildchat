import { storeChannelCustodianBundle } from "@repo/server";
import { handleApiError, json, requireApiUser } from "@/lib/api";

type Params = { params: Promise<{ guildId: string; channelId: string }> };

export async function PUT(request: Request, { params }: Params) {
  try {
    const { userId } = await requireApiUser();
    const { guildId, channelId } = await params;
    const body = (await request.json()) as { wrappedKey?: string };
    if (!body.wrappedKey?.trim()) {
      return json({ error: "wrappedKey is required" }, { status: 400 });
    }

    const result = await storeChannelCustodianBundle(
      userId,
      guildId,
      channelId,
      body.wrappedKey.trim(),
    );
    return json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
