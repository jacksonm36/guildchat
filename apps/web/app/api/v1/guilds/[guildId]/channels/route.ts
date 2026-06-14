import { createChannelSchema } from "@repo/shared";
import { createChannel, listChannels } from "@repo/server";
import { handleApiError, json, requireApiUser } from "@/lib/api";

type Params = { params: Promise<{ guildId: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    const { userId } = await requireApiUser();
    const { guildId } = await params;
    const channels = await listChannels(userId, guildId);
    return json({ channels });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request, { params }: Params) {
  try {
    const { userId } = await requireApiUser();
    const { guildId } = await params;
    const body = await request.json();
    const parsed = createChannelSchema.safeParse(body);
    if (!parsed.success) {
      return json({ error: "Invalid input", details: parsed.error.flatten() }, { status: 400 });
    }

    const channel = await createChannel(userId, guildId, parsed.data);
    return json({ channel }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
