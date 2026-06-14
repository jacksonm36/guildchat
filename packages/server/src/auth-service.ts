import { prisma, disconnectPrisma } from "@repo/db";
import type { RegisterInput } from "@repo/shared";
import { hashPassword, verifyPassword } from "./password";

export { disconnectPrisma as closeDb };

export async function registerUser(input: RegisterInput) {
  const passwordHash = await hashPassword(input.password);

  return prisma.user.create({
    data: {
      username: input.username,
      email: input.email.toLowerCase(),
      passwordHash,
    },
    select: {
      id: true,
      username: true,
      email: true,
    },
  });
}

export async function authenticateUser(email: string, password: string) {
  const user = await prisma.user.findUnique({
    where: { email: email.toLowerCase() },
  });

  if (!user) return null;

  const valid = await verifyPassword(user.passwordHash, password);
  if (!valid) return null;

  return {
    id: user.id,
    username: user.username,
    email: user.email,
    isAdmin: user.isAdmin,
  };
}

export async function writeAuditLog(entry: {
  actorId?: string;
  action: string;
  targetType?: string;
  targetId?: string;
  metadata?: string;
  ip?: string;
}) {
  await prisma.auditLog.create({
    data: entry,
  });
}
