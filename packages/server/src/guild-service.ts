import { prisma } from "@repo/db";
import {
  ALL_PERMISSIONS,
  DEFAULT_EVERYONE_PERMISSIONS,
  Permission,
} from "@repo/permissions";
import type { CreateGuildInput } from "@repo/shared";
import { BadRequestError, NotFoundError } from "./app-error";
import { invalidateGatewayUserSafe } from "./gateway-service";
import { provisionE2eKeysForMember } from "./e2e-custodian-service";
import { publishGuildMemberAdded } from "./member-service";
import { requireGuildMember, requireGuildPermission } from "./permission-service";
import { assertPlatformAdmin } from "./user-admin-service";
import { ensureGuildE2eCustodian } from "./e2e-custodian-service";

function guildSelect(userId: string) {
  return {
    id: true,
    name: true,
    iconKey: true,
    ownerId: true,
    createdAt: true,
    channels: {
      orderBy: { position: "asc" as const },
      select: {
        id: true,
        name: true,
        type: true,
        topic: true,
        position: true,
        parentId: true,
      },
    },
    roles: {
      orderBy: { position: "desc" as const },
      select: {
        id: true,
        name: true,
        color: true,
        permissions: true,
        position: true,
        isDefault: true,
      },
    },
    members: {
      where: { userId },
      select: { id: true },
    },
  };
}

export async function listUserGuilds(userId: string) {
  const owned = await prisma.guild.findMany({
    where: { ownerId: userId },
    select: guildSelect(userId),
    orderBy: { createdAt: "asc" },
  });

  const joined = await prisma.guild.findMany({
    where: {
      members: { some: { userId } },
      ownerId: { not: userId },
    },
    select: guildSelect(userId),
    orderBy: { createdAt: "asc" },
  });

  return [...owned, ...joined];
}

export async function listJoinableGuilds(userId: string) {
  return prisma.guild.findMany({
    where: {
      members: { none: { userId } },
    },
    select: {
      id: true,
      name: true,
      createdAt: true,
      _count: { select: { members: true } },
    },
    orderBy: { name: "asc" },
  });
}

export async function joinGuild(userId: string, guildId: string) {
  const guild = await prisma.guild.findUnique({
    where: { id: guildId },
    select: { id: true },
  });
  if (!guild) throw new NotFoundError("Server not found");

  const existing = await prisma.guildMember.findUnique({
    where: { guildId_userId: { guildId, userId } },
  });
  if (existing) throw new BadRequestError("You are already a member of this server");

  const everyoneRole = await prisma.role.findFirst({
    where: { guildId, isDefault: true },
    select: { id: true },
  });
  if (!everyoneRole) throw new BadRequestError("Server is missing @everyone role");

  await prisma.guildMember.create({
    data: {
      guildId,
      userId,
      roles: { create: [{ roleId: everyoneRole.id }] },
    },
  });

  invalidateGatewayUserSafe(userId);
  publishGuildMemberAdded(guildId, userId);
  void provisionE2eKeysForMember(userId, guildId).catch((error) => {
    console.error("[e2e] custodian provision failed:", error);
  });

  const defaultChannel = await prisma.channel.findFirst({
    where: { guildId, type: "text" },
    orderBy: { position: "asc" },
    select: { id: true },
  });

  return { guildId, defaultChannelId: defaultChannel?.id ?? null };
}

export async function getGuildForUser(userId: string, guildId: string) {
  await requireGuildMember(userId, guildId);

  const guild = await prisma.guild.findUnique({
    where: { id: guildId },
    select: guildSelect(userId),
  });

  if (!guild) throw new NotFoundError("Guild not found");
  return guild;
}

export async function createGuild(userId: string, input: CreateGuildInput) {
  await assertPlatformAdmin(userId);

  return prisma.$transaction(async (tx) => {
    const guild = await tx.guild.create({
      data: { name: input.name.trim(), ownerId: userId },
    });

    const everyoneRole = await tx.role.create({
      data: {
        guildId: guild.id,
        name: "@everyone",
        isDefault: true,
        permissions: DEFAULT_EVERYONE_PERMISSIONS,
        position: 0,
      },
    });

    const adminRole = await tx.role.create({
      data: {
        guildId: guild.id,
        name: "Admin",
        color: 0x5865f2,
        permissions: ALL_PERMISSIONS,
        position: 1,
      },
    });

    const member = await tx.guildMember.create({
      data: { guildId: guild.id, userId },
    });

    await tx.guildMemberRole.createMany({
      data: [
        { memberId: member.id, roleId: everyoneRole.id },
        { memberId: member.id, roleId: adminRole.id },
      ],
    });

    const generalText = await tx.channel.create({
      data: {
        guildId: guild.id,
        name: "general",
        type: "text",
        topic: "General discussion",
        position: 0n,
        e2eEnabled: true,
      },
    });

    await tx.channel.create({
      data: {
        guildId: guild.id,
        name: "General",
        type: "voice",
        position: 1n,
        e2eEnabled: true,
      },
    });

    return { guildId: guild.id, defaultChannelId: generalText.id };
  }).then(async (result) => {
    await ensureGuildE2eCustodian(result.guildId);
    return result;
  });
}

export async function updateGuild(
  userId: string,
  guildId: string,
  data: { name?: string },
) {
  await requireGuildPermission(userId, guildId, Permission.MANAGE_GUILD);

  return prisma.guild.update({
    where: { id: guildId },
    data: { name: data.name?.trim() },
    select: guildSelect(userId),
  });
}

export async function deleteGuild(userId: string, guildId: string) {
  const guild = await prisma.guild.findUnique({ where: { id: guildId } });
  if (!guild) throw new NotFoundError("Guild not found");
  if (guild.ownerId !== userId) {
    throw new BadRequestError("Only the server owner can delete the server");
  }

  await prisma.guild.delete({ where: { id: guildId } });
}
