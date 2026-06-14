import { SignJWT, jwtVerify } from "jose";

const ALG = "HS256";

export type GatewayTokenPayload = {
  userId: string;
  guildIds: string[];
};

export async function signGatewayToken(
  payload: GatewayTokenPayload,
  secret: string,
  expiresIn = "24h",
) {
  const key = new TextEncoder().encode(secret);
  return new SignJWT({ guilds: payload.guildIds })
    .setProtectedHeader({ alg: ALG })
    .setSubject(payload.userId)
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(key);
}

export async function verifyGatewayToken(
  token: string,
  secret: string,
): Promise<GatewayTokenPayload> {
  const key = new TextEncoder().encode(secret);
  const { payload } = await jwtVerify(token, key, { algorithms: [ALG] });
  const userId = payload.sub;
  if (!userId || typeof userId !== "string") {
    throw new Error("Invalid gateway token");
  }
  const guildIds = Array.isArray(payload.guilds)
    ? payload.guilds.filter((id): id is string => typeof id === "string")
    : [];
  return { userId, guildIds };
}
