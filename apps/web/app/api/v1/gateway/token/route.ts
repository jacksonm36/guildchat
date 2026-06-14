import { createGatewayConnectToken } from "@repo/server";
import { handleApiError, json, requireApiUser } from "@/lib/api";
import { enforceRateLimit } from "@/lib/rate-limit-api";

export async function GET() {
  try {
    const { userId, authSessionId } = await requireApiUser();
    enforceRateLimit(`gateway-token:${userId}`, 30, 60_000);
    const gateway = await createGatewayConnectToken(userId, authSessionId);
    return json(gateway);
  } catch (error) {
    return handleApiError(error);
  }
}
