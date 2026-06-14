import { createMessageSchema } from "@repo/shared";
import { createMessage, listMessages } from "@repo/server";
import { handleApiError, json, requireApiUser } from "@/lib/api";

type Params = { params: Promise<{ guildId: string; channelId: string }> };

export async function GET(request: Request, { params }: Params) {
  try {
    const { userId } = await requireApiUser();
    const { guildId, channelId } = await params;
    const limit = Number(new URL(request.url).searchParams.get("limit") ?? "50");
    const messages = await listMessages(userId, guildId, channelId, limit);
    return json({ messages });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request, { params }: Params) {
  try {
    const { userId } = await requireApiUser();
    const { guildId, channelId } = await params;
    const body = await request.json();
    const parsed = createMessageSchema.safeParse(body);
    if (!parsed.success) {
      return json({ error: "Invalid input" }, { status: 400 });
    }

    const message = await createMessage(userId, guildId, channelId, parsed.data);
    return json({ message }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
