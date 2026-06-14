import { joinGuild, listJoinableGuilds } from "@repo/server";
import { handleApiError, json, requireApiUser } from "@/lib/api";

export async function GET() {
  try {
    const { userId } = await requireApiUser();
    const guilds = await listJoinableGuilds(userId);
    return json({ guilds });
  } catch (error) {
    return handleApiError(error);
  }
}
