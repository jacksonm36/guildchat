import { prisma } from "@repo/db";
import { permissionsFromString } from "@repo/permissions";
import { Permission } from "@repo/permissions";
import type { CreateRoleInput, UpdateRoleInput } from "@repo/shared";
import { BadRequestError, NotFoundError } from "./app-error";
import { requireGuildPermission } from "./permission-service";

const roleSelect = {
  id: true,
  guildId: true,
  name: true,
  color: true,
  permissions: true,
  position: true,
  isDefault: true,
} as const;

export async function listRoles(userId: string, guildId: string) {
  await requireGuildPermission(userId, guildId, Permission.MANAGE_ROLES);

  return prisma.role.findMany({
    where: { guildId },
    orderBy: { position: "desc" },
    select: roleSelect,
  });
}

export async function createRole(
  userId: string,
  guildId: string,
  input: CreateRoleInput,
) {
  await requireGuildPermission(userId, guildId, Permission.MANAGE_ROLES);

  const maxPosition = await prisma.role.aggregate({
    where: { guildId },
    _max: { position: true },
  });

  return prisma.role.create({
    data: {
      guildId,
      name: input.name.trim(),
      color: input.color,
      permissions: permissionsFromString(input.permissions),
      position: input.position ?? (maxPosition._max.position ?? 0) + 1,
    },
    select: roleSelect,
  });
}

export async function updateRole(
  userId: string,
  guildId: string,
  roleId: string,
  input: UpdateRoleInput,
) {
  await requireGuildPermission(userId, guildId, Permission.MANAGE_ROLES);

  const role = await prisma.role.findFirst({ where: { id: roleId, guildId } });
  if (!role) throw new NotFoundError("Role not found");
  if (role.isDefault && input.name && input.name !== "@everyone") {
    throw new BadRequestError("Cannot rename the @everyone role");
  }

  return prisma.role.update({
    where: { id: roleId },
    data: {
      name: input.name?.trim(),
      color: input.color,
      position: input.position,
      permissions:
        input.permissions !== undefined
          ? permissionsFromString(input.permissions)
          : undefined,
    },
    select: roleSelect,
  });
}

export async function deleteRole(
  userId: string,
  guildId: string,
  roleId: string,
) {
  await requireGuildPermission(userId, guildId, Permission.MANAGE_ROLES);

  const role = await prisma.role.findFirst({ where: { id: roleId, guildId } });
  if (!role) throw new NotFoundError("Role not found");
  if (role.isDefault) throw new BadRequestError("Cannot delete @everyone");

  await prisma.role.delete({ where: { id: roleId } });
}
