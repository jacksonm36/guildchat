import { registerIdentityKey } from "@repo/server";
import { handleApiError, json, requireApiUser } from "@/lib/api";

export async function POST(request: Request) {
  try {
    const { userId, authSessionId } = await requireApiUser();
    const body = (await request.json()) as {
      deviceId?: string;
      publicKey?: string;
      privateKey?: string;
    };
    if (!body.publicKey) {
      return json({ error: "publicKey is required" }, { status: 400 });
    }

    const key = await registerIdentityKey(
      userId,
      authSessionId,
      body.deviceId ?? "account",
      body.publicKey,
      body.privateKey,
    );
    return json({ key });
  } catch (error) {
    return handleApiError(error);
  }
}
