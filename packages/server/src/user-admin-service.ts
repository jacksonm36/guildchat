import { prisma } from "@repo/db";
import type { AdminCreateUserInput, AdminUpdateUserInput } from "@repo/shared";
import { BadRequestError, ForbiddenError, NotFoundError } from "./app-error";
import { invalidateGatewayUserSafe } from "./gateway-service";
import { hashPassword } from "./password";

const userSelect = {
  id: true,
  username: true,
  email: true,
  isAdmin: true,
  createdAt: true,
} as const;

export async function assertPlatformAdmin(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user?.isAdmin) throw new ForbiddenError("Platform admin required");
  return user;
}

export async function listUsers(adminUserId: string) {
  await assertPlatformAdmin(adminUserId);

  return prisma.user.findMany({
    orderBy: { createdAt: "desc" },
    select: userSelect,
  });
}

export async function createUser(adminUserId: string, input: AdminCreateUserInput) {
  await assertPlatformAdmin(adminUserId);

  const passwordHash = await hashPassword(input.password);
  return prisma.user.create({
    data: {
      username: input.username,
      email: input.email.toLowerCase(),
      passwordHash,
      isAdmin: input.isAdmin ?? false,
    },
    select: userSelect,
  });
}

export async function updateUser(
  adminUserId: string,
  targetUserId: string,
  input: AdminUpdateUserInput,
) {
  await assertPlatformAdmin(adminUserId);

  const target = await prisma.user.findUnique({ where: { id: targetUserId } });
  if (!target) throw new NotFoundError("User not found");

  if (target.id === adminUserId && input.isAdmin === false) {
    throw new BadRequestError("You cannot remove your own admin access");
  }

  const passwordChanging = Boolean(input.password);

  const user = await prisma.user.update({
    where: { id: targetUserId },
    data: {
      username: input.username,
      email: input.email?.toLowerCase(),
      isAdmin: input.isAdmin,
      passwordHash: input.password
        ? await hashPassword(input.password)
        : undefined,
    },
    select: userSelect,
  });

  if (passwordChanging) {
    const { revokeAllAuthSessionsOnCredentialChange } = await import("./session-service");
    await revokeAllAuthSessionsOnCredentialChange(targetUserId);
  }

  return user;
}

export async function deleteUser(adminUserId: string, targetUserId: string) {
  await assertPlatformAdmin(adminUserId);
  if (adminUserId === targetUserId) {
    throw new BadRequestError("You cannot delete your own account here");
  }

  const { revokeAllAuthSessions } = await import("./session-service");
  await revokeAllAuthSessions(adminUserId, targetUserId, { asAdmin: true });

  await prisma.user.delete({ where: { id: targetUserId } });
  invalidateGatewayUserSafe(targetUserId);
}

export type { AdminCreateUserInput, AdminUpdateUserInput };
