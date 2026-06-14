import { addMemberSchema } from "@repo/shared";
import { addMember, listMembers } from "@repo/server";
import { handleApiError, json, requireApiUser } from "@/lib/api";

type Params = { params: Promise<{ guildId: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    const { userId } = await requireApiUser();
    const { guildId } = await params;
    const members = await listMembers(userId, guildId);
    return json({ members });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request, { params }: Params) {
  try {
    const { userId } = await requireApiUser();
    const { guildId } = await params;
    const body = await request.json();
    const parsed = addMemberSchema.safeParse(body);
    if (!parsed.success) {
      return json({ error: "Invalid input" }, { status: 400 });
    }

    const member = await addMember(userId, guildId, parsed.data);
    return json({ member }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
