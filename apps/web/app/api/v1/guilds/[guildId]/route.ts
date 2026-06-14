import { updateGuildSchema } from "@repo/shared";
import { deleteGuild, getGuildForUser, updateGuild } from "@repo/server";
import { handleApiError, json, requireApiUser } from "@/lib/api";

type Params = { params: Promise<{ guildId: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    const { userId } = await requireApiUser();
    const { guildId } = await params;
    const guild = await getGuildForUser(userId, guildId);
    return json({ guild });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request, { params }: Params) {
  try {
    const { userId } = await requireApiUser();
    const { guildId } = await params;
    const body = await request.json();
    const parsed = updateGuildSchema.safeParse(body);
    if (!parsed.success) {
      return json({ error: "Invalid input" }, { status: 400 });
    }

    const guild = await updateGuild(userId, guildId, parsed.data);
    return json({ guild });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(_request: Request, { params }: Params) {
  try {
    const { userId } = await requireApiUser();
    const { guildId } = await params;
    await deleteGuild(userId, guildId);
    return json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
