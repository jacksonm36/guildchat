import { disconnectPrisma, loadRootEnv } from "@repo/db";
import { getChannelKeyBundle } from "./e2e-service";

loadRootEnv();

async function main() {
  const admin = await import("@repo/db").then((m) =>
    m.prisma.user.findUnique({ where: { username: "admin" }, select: { id: true } }),
  );
  const channel = await import("@repo/db").then((m) =>
    m.prisma.channel.findFirst({
      where: { name: "general", e2eEnabled: true },
      select: { id: true, guildId: true, name: true },
    }),
  );
  if (!admin || !channel) {
    console.log("missing admin or channel");
    return;
  }

  const result = await getChannelKeyBundle(
    admin.id,
    channel.guildId,
    channel.id,
    "account",
  );
  console.log(
    JSON.stringify(
      {
        channel: channel.name,
        hasWrappedKey: Boolean(result.wrappedKey),
        wrappedKeyLen: result.wrappedKey?.length ?? 0,
        hasChannelKeys: result.hasChannelKeys,
        bootstrapAllowed: result.bootstrapAllowed,
        needsCustodianBundle: result.needsCustodianBundle,
      },
      null,
      2,
    ),
  );
}

main()
  .then(() => disconnectPrisma())
  .catch(async (error) => {
    console.error(error);
    await disconnectPrisma();
    process.exit(1);
  });
