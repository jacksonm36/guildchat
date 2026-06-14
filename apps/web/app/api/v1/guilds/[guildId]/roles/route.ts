import { createRoleSchema } from "@repo/shared";
import { createRole, listRoles } from "@repo/server";
import { handleApiError, json, requireApiUser } from "@/lib/api";

type Params = { params: Promise<{ guildId: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    const { userId } = await requireApiUser();
    const { guildId } = await params;
    const roles = await listRoles(userId, guildId);
    return json({ roles });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request, { params }: Params) {
  try {
    const { userId } = await requireApiUser();
    const { guildId } = await params;
    const body = await request.json();
    const parsed = createRoleSchema.safeParse(body);
    if (!parsed.success) {
      return json({ error: "Invalid input" }, { status: 400 });
    }

    const role = await createRole(userId, guildId, parsed.data);
    return json({ role }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
