import { prisma } from "@repo/db";
import { hasPermission, Permission } from "@repo/permissions";
import { AccessToken } from "livekit-server-sdk";
import { BadRequestError, NotFoundError } from "./app-error";
import {
  requireGuildPermission,
  resolveMemberPermissions,
} from "./permission-service";

function getLiveKitConfig() {
  return {
    url: process.env.LIVEKIT_URL ?? "ws://localhost:7880",
    apiKey: process.env.LIVEKIT_API_KEY ?? "devkey",
    apiSecret: process.env.LIVEKIT_API_SECRET ?? "secret",
  };
}

export function voiceRoomName(guildId: string, channelId: string) {
  return `guild-${guildId}-channel-${channelId}`;
}

export async function createVoiceJoinToken(
  userId: string,
  guildId: string,
  channelId: string,
  displayName: string,
) {
  const channel = await prisma.channel.findFirst({
    where: { id: channelId, guildId, type: "voice" },
  });
  if (!channel) throw new NotFoundError("Voice channel not found");

  await requireGuildPermission(userId, guildId, Permission.CONNECT, channelId);

  const permissions = await resolveMemberPermissions(userId, guildId, channelId);
  const canPublish = hasPermission(permissions, Permission.SPEAK);

  const { url, apiKey, apiSecret } = getLiveKitConfig();
  if (!apiKey || !apiSecret) {
    throw new BadRequestError("LiveKit is not configured");
  }

  const roomName = voiceRoomName(guildId, channelId);
  const token = new AccessToken(apiKey, apiSecret, {
    identity: userId,
    name: displayName,
    ttl: process.env.VOICE_TOKEN_TTL ?? "1h",
  });

  token.addGrant({
    roomJoin: true,
    room: roomName,
    canPublish,
    canSubscribe: true,
    canPublishData: false,
  });

  return {
    token: await token.toJwt(),
    url,
    roomName,
    channelName: channel.name,
    canPublish,
  };
}
