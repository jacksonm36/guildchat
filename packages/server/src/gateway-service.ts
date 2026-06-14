import { prisma } from "@repo/db";
import {
  signGatewayToken,
  type GatewayDispatchPayload,
  type GatewayInvalidateBody,
  type GatewayPublishBody,
} from "@repo/shared";

function getGatewayConfig() {
  return {
    jwtSecret:
      process.env.GATEWAY_JWT_SECRET ??
      process.env.AUTH_SECRET ??
      "dev-gateway-secret",
    internalBaseUrl:
      process.env.GATEWAY_INTERNAL_URL?.replace(/\/internal\/publish\/?$/, "") ??
      "http://127.0.0.1:4000",
    internalSecret:
      process.env.GATEWAY_INTERNAL_SECRET ??
      process.env.GATEWAY_JWT_SECRET ??
      process.env.AUTH_SECRET ??
      "dev-gateway-secret",
    publicUrl:
      process.env.GATEWAY_PUBLIC_URL ?? "ws://localhost:4000/gateway",
    tokenTtl: process.env.GATEWAY_TOKEN_TTL ?? "4h",
  };
}

export type SerializedGateway<T> = T extends bigint
  ? string
  : T extends Date
    ? string
    : T extends Array<infer U>
      ? SerializedGateway<U>[]
      : T extends object
        ? { [K in keyof T]: SerializedGateway<T[K]> }
        : T;

export function serializeForGateway<T>(value: T): SerializedGateway<T> {
  return JSON.parse(
    JSON.stringify(value, (_key, current) =>
      typeof current === "bigint" ? current.toString() : current,
    ),
  ) as SerializedGateway<T>;
}

export async function createGatewayConnectToken(userId: string, authSessionId?: string) {
  if (authSessionId) {
    const { assertAuthSessionActive } = await import("./session-service");
    await assertAuthSessionActive(authSessionId, userId);
  }

  const memberships = await prisma.guildMember.findMany({
    where: { userId },
    select: { guildId: true },
  });

  const { jwtSecret, publicUrl, tokenTtl } = getGatewayConfig();
  const guildIds = memberships.map((membership) => membership.guildId);
  const token = await signGatewayToken({ userId, guildIds }, jwtSecret, tokenTtl);

  return { token, url: publicUrl, guildIds };
}

export async function publishGatewayEvent(
  guildId: string,
  event: GatewayDispatchPayload,
) {
  const { internalBaseUrl, internalSecret } = getGatewayConfig();
  const body: GatewayPublishBody = { guildId, event };

  const response = await fetch(`${internalBaseUrl}/internal/publish`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${internalSecret}`,
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`Gateway publish failed (${response.status}): ${text}`);
  }
}

export function publishGatewayEventSafe(
  guildId: string,
  event: GatewayDispatchPayload,
) {
  void publishGatewayEvent(guildId, event).catch((error) => {
    console.error("[gateway] publish failed:", error);
  });
}

export async function invalidateGatewayUser(userId: string) {
  const { internalBaseUrl, internalSecret } = getGatewayConfig();
  const body: GatewayInvalidateBody = { userId };

  const response = await fetch(`${internalBaseUrl}/internal/invalidate-user`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${internalSecret}`,
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`Gateway invalidate failed (${response.status}): ${text}`);
  }
}

export function invalidateGatewayUserSafe(userId: string) {
  void invalidateGatewayUser(userId).catch((error) => {
    console.error("[gateway] invalidate failed:", error);
  });
}
