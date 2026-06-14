import { getChannelKeyBundle, storeOwnChannelKeyBundle } from "@repo/server";
import { handleApiError, json, requireApiUser } from "@/lib/api";

type Params = { params: Promise<{ guildId: string; channelId: string }> };

export async function GET(request: Request, { params }: Params) {
  try {
    const { userId } = await requireApiUser();
    const { guildId, channelId } = await params;
    const deviceId = new URL(request.url).searchParams.get("deviceId")?.trim();
    if (!deviceId) {
      return json({ error: "deviceId query parameter is required" }, { status: 400 });
    }
    const bundle = await getChannelKeyBundle(userId, guildId, channelId, deviceId);
    return json(bundle);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PUT(request: Request, { params }: Params) {
  try {
    const { userId } = await requireApiUser();
    const { guildId, channelId } = await params;
    const body = (await request.json()) as { wrappedKey?: string; deviceId?: string };
    if (!body.wrappedKey?.trim()) {
      return json({ error: "wrappedKey is required" }, { status: 400 });
    }
    if (!body.deviceId?.trim()) {
      return json({ error: "deviceId is required" }, { status: 400 });
    }

    const result = await storeOwnChannelKeyBundle(
      userId,
      guildId,
      channelId,
      body.deviceId.trim(),
      body.wrappedKey.trim(),
    );
    return json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
