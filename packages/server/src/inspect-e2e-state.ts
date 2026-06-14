import { disconnectPrisma, loadRootEnv, prisma } from "@repo/db";

loadRootEnv();

async function main() {
  const bundles = await prisma.channelKeyBundle.findMany({
    select: {
      channelId: true,
      userId: true,
      deviceId: true,
      user: { select: { username: true } },
      channel: { select: { name: true } },
    },
  });
  const custodian = await prisma.channelCustodianBundle.findMany({
    select: { channelId: true, channel: { select: { name: true } } },
  });
  const identityKeys = await prisma.userIdentityKey.findMany({
    where: { revokedAt: null },
    select: {
      userId: true,
      deviceId: true,
      user: { select: { username: true } },
    },
  });
  const users = await prisma.user.findMany({
    select: { username: true, e2eAccountPublicKey: true, e2eAccountFingerprint: true },
  });

  console.log(JSON.stringify({ bundles, custodian, identityKeys, users }, null, 2));
}

main()
  .then(() => disconnectPrisma())
  .catch(async (error) => {
    console.error(error);
    await disconnectPrisma();
    process.exit(1);
  });
