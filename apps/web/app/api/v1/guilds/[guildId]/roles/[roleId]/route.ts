import { updateRoleSchema } from "@repo/shared";
import { deleteRole, updateRole } from "@repo/server";
import { handleApiError, json, requireApiUser } from "@/lib/api";

type Params = { params: Promise<{ guildId: string; roleId: string }> };

export async function PATCH(request: Request, { params }: Params) {
  try {
    const { userId } = await requireApiUser();
    const { guildId, roleId } = await params;
    const body = await request.json();
    const parsed = updateRoleSchema.safeParse(body);
    if (!parsed.success) {
      return json({ error: "Invalid input" }, { status: 400 });
    }

    const role = await updateRole(userId, guildId, roleId, parsed.data);
    return json({ role });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(_request: Request, { params }: Params) {
  try {
    const { userId } = await requireApiUser();
    const { guildId, roleId } = await params;
    await deleteRole(userId, guildId, roleId);
    return json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
