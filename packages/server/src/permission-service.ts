import { prisma } from "@repo/db";
import {
  ALL_PERMISSIONS,
  DEFAULT_EVERYONE_PERMISSIONS,
  hasPermission,
  Permission,
} from "@repo/permissions";
import { ForbiddenError, NotFoundError } from "./app-error";

export async function resolveMemberPermissions(
  userId: string,
  guildId: string,
  channelId?: string,
): Promise<bigint> {
  const guild = await prisma.guild.findUnique({ where: { id: guildId } });
  if (!guild) throw new NotFoundError("Guild not found");

  if (guild.ownerId === userId) return ALL_PERMISSIONS;

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (user?.isAdmin) return ALL_PERMISSIONS;

  const member = await prisma.guildMember.findUnique({
    where: { guildId_userId: { guildId, userId } },
    include: {
      roles: { include: { role: true } },
    },
  });

  if (!member) return 0n;

  const everyoneRole = await prisma.role.findFirst({
    where: { guildId, isDefault: true },
  });

  let permissions = everyoneRole ? everyoneRole.permissions : 0n;
  for (const assignment of member.roles) {
    permissions |= assignment.role.permissions;
  }

  if (!channelId) return permissions;

  const overwrites = await prisma.channelPermissionOverwrite.findMany({
    where: { channelId },
  });

  let allow = 0n;
  let deny = 0n;
  const memberRoleIds = new Set(member.roles.map((entry) => entry.roleId));

  for (const overwrite of overwrites) {
    const matchesRole =
      overwrite.targetType === "role" && memberRoleIds.has(overwrite.targetId);
    const matchesMember =
      overwrite.targetType === "member" && overwrite.targetId === member.id;

    if (matchesRole || matchesMember) {
      allow |= overwrite.allow;
      deny |= overwrite.deny;
    }
  }

  return (permissions & ~deny) | allow;
}

export async function requireGuildPermission(
  userId: string,
  guildId: string,
  required: bigint,
  channelId?: string,
): Promise<bigint> {
  const permissions = await resolveMemberPermissions(userId, guildId, channelId);
  if (!hasPermission(permissions, required)) {
    throw new ForbiddenError("Missing permission");
  }
  return permissions;
}

export async function requireGuildMember(userId: string, guildId: string) {
  const guild = await prisma.guild.findUnique({ where: { id: guildId } });
  if (!guild) throw new NotFoundError("Guild not found");

  if (guild.ownerId === userId) return { guild, isOwner: true };

  const member = await prisma.guildMember.findUnique({
    where: { guildId_userId: { guildId, userId } },
  });

  if (!member) throw new ForbiddenError("Not a member of this server");

  return { guild, member, isOwner: false };
}

export { DEFAULT_EVERYONE_PERMISSIONS, Permission, ALL_PERMISSIONS };
