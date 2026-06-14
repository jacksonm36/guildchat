import { adminCreateUserSchema } from "@repo/shared";
import { createUser, listUsers } from "@repo/server";
import { handleApiError, json, requireApiUser } from "@/lib/api";

export async function GET() {
  try {
    const { userId } = await requireApiUser();
    const users = await listUsers(userId);
    return json({ users });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const { userId } = await requireApiUser();
    const body = await request.json();
    const parsed = adminCreateUserSchema.safeParse(body);
    if (!parsed.success) {
      return json({ error: "Invalid input", details: parsed.error.flatten() }, { status: 400 });
    }

    const user = await createUser(userId, parsed.data);
    return json({ user }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
