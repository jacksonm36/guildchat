import { fileURLToPath } from "node:url";
import { disconnectPrisma, prisma } from "@repo/db";
import { hashPassword } from "./password";

const ADMIN_USERNAME = process.env.ADMIN_USERNAME ?? "admin";
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL ?? "admin@admin.local").toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? "admin";

export async function seedAdminUser() {
  const passwordHash = await hashPassword(ADMIN_PASSWORD);

  const existing = await prisma.user.findFirst({
    where: {
      OR: [{ username: ADMIN_USERNAME }, { email: ADMIN_EMAIL }],
    },
    select: { id: true },
  });

  if (existing) {
    await prisma.user.update({
      where: { id: existing.id },
      data: {
        isAdmin: true,
        passwordHash,
      },
    });

    console.log(
      `Updated admin user "${ADMIN_USERNAME}" (${ADMIN_EMAIL}) — password reset to configured value`,
    );
    return existing.id;
  }

  const user = await prisma.user.create({
    data: {
      username: ADMIN_USERNAME,
      email: ADMIN_EMAIL,
      passwordHash,
      isAdmin: true,
    },
    select: { id: true },
  });

  console.log(`Created admin user "${ADMIN_USERNAME}" (${ADMIN_EMAIL})`);
  return user.id;
}

const isDirectRun = process.argv[1] === fileURLToPath(import.meta.url);

if (isDirectRun) {
  const { loadRootEnv } = await import("@repo/db");
  loadRootEnv();
  seedAdminUser()
    .then(async () => {
      await disconnectPrisma();
      process.exit(0);
    })
    .catch(async (error) => {
      console.error("Failed to seed admin user:", error);
      await disconnectPrisma();
      process.exit(1);
    });
}
