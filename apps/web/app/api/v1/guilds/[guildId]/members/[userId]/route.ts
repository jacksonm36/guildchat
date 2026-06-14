import { updateMemberSchema } from "@repo/shared";
import { removeMember, updateMember } from "@repo/server";
import { handleApiError, json, requireApiUser } from "@/lib/api";

type Params = { params: Promise<{ guildId: string; userId: string }> };

export async function PATCH(request: Request, { params }: Params) {
  try {
    const { userId: actorId } = await requireApiUser();
    const { guildId, userId: targetUserId } = await params;
    const body = await request.json();
    const parsed = updateMemberSchema.safeParse(body);
    if (!parsed.success) {
      return json({ error: "Invalid input" }, { status: 400 });
    }

    const member = await updateMember(actorId, guildId, targetUserId, parsed.data);
    return json({ member });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(_request: Request, { params }: Params) {
  try {
    const { userId: actorId } = await requireApiUser();
    const { guildId, userId: targetUserId } = await params;
    await removeMember(actorId, guildId, targetUserId);
    return json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
