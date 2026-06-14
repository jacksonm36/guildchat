import { adminUpdateUserSchema } from "@repo/shared";
import { deleteUser, updateUser } from "@repo/server";
import { handleApiError, json, requireApiUser } from "@/lib/api";

type Params = { params: Promise<{ userId: string }> };

export async function PATCH(request: Request, { params }: Params) {
  try {
    const { userId: adminId } = await requireApiUser();
    const { userId: targetUserId } = await params;
    const body = await request.json();
    const parsed = adminUpdateUserSchema.safeParse(body);
    if (!parsed.success) {
      return json({ error: "Invalid input" }, { status: 400 });
    }

    const user = await updateUser(adminId, targetUserId, parsed.data);
    return json({ user });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(_request: Request, { params }: Params) {
  try {
    const { userId: adminId } = await requireApiUser();
    const { userId: targetUserId } = await params;
    await deleteUser(adminId, targetUserId);
    return json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
