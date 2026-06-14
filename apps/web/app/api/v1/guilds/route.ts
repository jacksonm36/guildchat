import { createGuildSchema } from "@repo/shared";
import { createGuild, listUserGuilds } from "@repo/server";
import { handleApiError, json, requireApiUser } from "@/lib/api";

export async function GET() {
  try {
    const { userId } = await requireApiUser();
    const guilds = await listUserGuilds(userId);
    return json({ guilds });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const { userId, isAdmin } = await requireApiUser();
    if (!isAdmin) {
      const { ForbiddenError } = await import("@repo/server");
      throw new ForbiddenError("Only platform admins can create servers");
    }
    const body = await request.json();
    const parsed = createGuildSchema.safeParse(body);
    if (!parsed.success) {
      return json({ error: "Invalid input", details: parsed.error.flatten() }, { status: 400 });
    }

    const result = await createGuild(userId, parsed.data);
    return json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
