import { getUserAccountE2eIdentity, storeUserAccountE2eIdentity } from "@repo/server";
import { handleApiError, json, requireApiUser } from "@/lib/api";

export async function GET() {
  try {
    const { userId } = await requireApiUser();
    const identity = await getUserAccountE2eIdentity(userId);
    return json({ identity });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PUT(request: Request) {
  try {
    const { userId, authSessionId } = await requireApiUser();
    const body = (await request.json()) as { publicKey?: string; privateKey?: string };
    if (!body.publicKey || !body.privateKey) {
      return json({ error: "publicKey and privateKey are required" }, { status: 400 });
    }

    const identity = await storeUserAccountE2eIdentity(
      userId,
      authSessionId,
      body.publicKey,
      body.privateKey,
    );
    return json({ identity });
  } catch (error) {
    return handleApiError(error);
  }
}
