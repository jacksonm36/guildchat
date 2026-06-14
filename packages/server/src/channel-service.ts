import { prisma } from "@repo/db";
import { Permission } from "@repo/permissions";
import type { CreateChannelInput, UpdateChannelInput } from "@repo/shared";
import { BadRequestError, NotFoundError } from "./app-error";
import { requireGuildMember, requireGuildPermission } from "./permission-service";

const channelSelect = {
  id: true,
  guildId: true,
  name: true,
  type: true,
  topic: true,
  position: true,
  parentId: true,
  createdAt: true,
} as const;

export async function listChannels(userId: string, guildId: string) {
  await requireGuildMember(userId, guildId);
  await requireGuildPermission(userId, guildId, Permission.VIEW_CHANNEL);

  return prisma.channel.findMany({
    where: { guildId },
    orderBy: { position: "asc" },
    select: channelSelect,
  });
}

export async function createChannel(
  userId: string,
  guildId: string,
  input: CreateChannelInput,
) {
  await requireGuildPermission(userId, guildId, Permission.MANAGE_CHANNELS);

  const maxPosition = await prisma.channel.aggregate({
    where: { guildId },
    _max: { position: true },
  });

  return prisma.channel.create({
    data: {
      guildId,
      name: input.name,
      type: input.type,
      topic: input.topic,
      parentId: input.parentId,
      position: BigInt(input.position ?? Number(maxPosition._max.position ?? 0n) + 1),
      e2eEnabled: true,
    },
    select: channelSelect,
  });
}

export async function updateChannel(
  userId: string,
  guildId: string,
  channelId: string,
  input: UpdateChannelInput,
) {
  await requireGuildPermission(
    userId,
    guildId,
    Permission.MANAGE_CHANNELS,
    channelId,
  );

  const channel = await prisma.channel.findFirst({
    where: { id: channelId, guildId },
  });
  if (!channel) throw new NotFoundError("Channel not found");

  return prisma.channel.update({
    where: { id: channelId },
    data: {
      name: input.name,
      topic: input.topic,
      parentId: input.parentId,
      position:
        input.position !== undefined ? BigInt(input.position) : undefined,
    },
    select: channelSelect,
  });
}

export async function deleteChannel(
  userId: string,
  guildId: string,
  channelId: string,
) {
  await requireGuildPermission(
    userId,
    guildId,
    Permission.MANAGE_CHANNELS,
    channelId,
  );

  const channel = await prisma.channel.findFirst({
    where: { id: channelId, guildId },
  });
  if (!channel) throw new NotFoundError("Channel not found");
  if (channel.type === "text" && channel.name === "general") {
    throw new BadRequestError("Cannot delete the default #general channel");
  }

  await prisma.channel.delete({ where: { id: channelId } });
}

export async function getChannelForUser(
  userId: string,
  guildId: string,
  channelId: string,
) {
  await requireGuildPermission(
    userId,
    guildId,
    Permission.VIEW_CHANNEL,
    channelId,
  );

  const channel = await prisma.channel.findFirst({
    where: { id: channelId, guildId },
    select: channelSelect,
  });

  if (!channel) throw new NotFoundError("Channel not found");
  return channel;
}
