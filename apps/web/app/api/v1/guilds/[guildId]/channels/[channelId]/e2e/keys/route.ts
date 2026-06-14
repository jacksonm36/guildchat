import { upsertChannelKeyBundles } from "@repo/server";
import { handleApiError, json, requireApiUser } from "@/lib/api";

type Params = { params: Promise<{ guildId: string; channelId: string }> };

export async function PUT(request: Request, { params }: Params) {
  try {
    const { userId } = await requireApiUser();
    const { guildId, channelId } = await params;
    const body = (await request.json()) as {
      bundles?: { userId: string; deviceId: string; wrappedKey: string }[];
    };

    if (!body.bundles?.length) {
      return json({ error: "bundles are required" }, { status: 400 });
    }

    const result = await upsertChannelKeyBundles(
      userId,
      guildId,
      channelId,
      body.bundles,
    );
    return json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
