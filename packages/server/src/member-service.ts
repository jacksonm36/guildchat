import { prisma } from "@repo/db";
import { Permission } from "@repo/permissions";
import type { AddMemberInput, UpdateMemberInput } from "@repo/shared";
import { BadRequestError, ForbiddenError, NotFoundError } from "./app-error";
import { publishGatewayEventSafe, serializeForGateway, invalidateGatewayUserSafe } from "./gateway-service";
import { requireGuildMember, requireGuildPermission } from "./permission-service";

const memberSelect = {
  id: true,
  guildId: true,
  userId: true,
  nickname: true,
  joinedAt: true,
  user: {
    select: {
      id: true,
      username: true,
      email: true,
      isAdmin: true,
    },
  },
  roles: {
    select: {
      role: {
        select: {
          id: true,
          name: true,
          color: true,
          permissions: true,
          position: true,
          isDefault: true,
        },
      },
    },
  },
} as const;

export async function publishGuildMemberAdded(guildId: string, userId: string) {
  const member = await prisma.guildMember.findUnique({
    where: { guildId_userId: { guildId, userId } },
    select: memberSelect,
  });
  if (!member) return;

  publishGatewayEventSafe(guildId, {
    t: "GUILD_MEMBER_ADD",
    d: { guildId, member: serializeForGateway(member) },
  });
}

export async function listMembers(userId: string, guildId: string) {
  await requireGuildMember(userId, guildId);

  return prisma.guildMember.findMany({
    where: { guildId },
    orderBy: { joinedAt: "asc" },
    select: memberSelect,
  });
}

export async function addMember(
  actorId: string,
  guildId: string,
  input: AddMemberInput,
) {
  await requireGuildPermission(actorId, guildId, Permission.MANAGE_GUILD);

  const userId =
    input.userId ??
    (
      await prisma.user.findUnique({
        where: { email: input.email!.toLowerCase() },
        select: { id: true },
      })
    )?.id;

  if (!userId) throw new NotFoundError("User not found");

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new NotFoundError("User not found");

  const existing = await prisma.guildMember.findUnique({
    where: { guildId_userId: { guildId, userId } },
  });
  if (existing) throw new BadRequestError("User is already a member");

  const everyoneRole = await prisma.role.findFirst({
    where: { guildId, isDefault: true },
  });
  if (!everyoneRole) throw new BadRequestError("Server is missing @everyone role");

  const roleIds = new Set(input.roleIds ?? []);
  roleIds.add(everyoneRole.id);

  const member = await prisma.guildMember.create({
    data: {
      guildId,
      userId,
      nickname: input.nickname,
      roles: {
        create: [...roleIds].map((roleId) => ({ roleId })),
      },
    },
    select: memberSelect,
  });

  publishGatewayEventSafe(guildId, {
    t: "GUILD_MEMBER_ADD",
    d: { guildId, member: serializeForGateway(member) },
  });

  invalidateGatewayUserSafe(userId);

  return member;
}

export async function updateMember(
  actorId: string,
  guildId: string,
  targetUserId: string,
  input: UpdateMemberInput,
) {
  const guild = await prisma.guild.findUnique({ where: { id: guildId } });
  if (!guild) throw new NotFoundError("Guild not found");

  const member = await prisma.guildMember.findUnique({
    where: { guildId_userId: { guildId, userId: targetUserId } },
  });
  if (!member) throw new NotFoundError("Member not found");

  if (input.nickname !== undefined) {
    await requireGuildPermission(actorId, guildId, Permission.MANAGE_NICKNAMES);
  }

  if (input.roleIds) {
    await requireGuildPermission(actorId, guildId, Permission.MANAGE_ROLES);
    if (guild.ownerId === targetUserId) {
      throw new BadRequestError("Cannot change roles for the server owner");
    }

    const everyoneRole = await prisma.role.findFirst({
      where: { guildId, isDefault: true },
    });
    if (!everyoneRole) throw new BadRequestError("Server is missing @everyone role");

    const roleIds = new Set(input.roleIds);
    roleIds.add(everyoneRole.id);

    await prisma.guildMemberRole.deleteMany({ where: { memberId: member.id } });
    await prisma.guildMemberRole.createMany({
      data: [...roleIds].map((roleId) => ({ memberId: member.id, roleId })),
    });
  }

  const updated = await prisma.guildMember.update({
    where: { id: member.id },
    data: { nickname: input.nickname },
    select: memberSelect,
  });

  publishGatewayEventSafe(guildId, {
    t: "GUILD_MEMBER_UPDATE",
    d: { guildId, member: serializeForGateway(updated) },
  });

  return updated;
}

export async function removeMember(
  actorId: string,
  guildId: string,
  targetUserId: string,
) {
  const guild = await prisma.guild.findUnique({ where: { id: guildId } });
  if (!guild) throw new NotFoundError("Guild not found");
  if (guild.ownerId === targetUserId) {
    throw new BadRequestError("Cannot remove the server owner");
  }

  await requireGuildPermission(actorId, guildId, Permission.KICK_MEMBERS);

  const member = await prisma.guildMember.findUnique({
    where: { guildId_userId: { guildId, userId: targetUserId } },
  });
  if (!member) throw new NotFoundError("Member not found");
  if (targetUserId === actorId) {
    throw new ForbiddenError("Use leave server instead of kicking yourself");
  }

  publishGatewayEventSafe(guildId, {
    t: "GUILD_MEMBER_REMOVE",
    d: { guildId, userId: targetUserId },
  });

  await prisma.guildMember.delete({ where: { id: member.id } });
  invalidateGatewayUserSafe(targetUserId);
}

export async function leaveGuild(userId: string, guildId: string) {
  const guild = await prisma.guild.findUnique({ where: { id: guildId } });
  if (!guild) throw new NotFoundError("Guild not found");
  if (guild.ownerId === userId) {
    throw new BadRequestError("Transfer ownership before leaving your server");
  }

  const member = await prisma.guildMember.findUnique({
    where: { guildId_userId: { guildId, userId } },
  });
  if (!member) throw new NotFoundError("Member not found");

  publishGatewayEventSafe(guildId, {
    t: "GUILD_MEMBER_REMOVE",
    d: { guildId, userId },
  });

  await prisma.guildMember.delete({ where: { id: member.id } });
  invalidateGatewayUserSafe(userId);
}
