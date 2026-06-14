import { prisma } from "@repo/db";
import { Permission } from "@repo/permissions";
import {
  generateIdentityKeyPair,
  unwrapChannelKeyForUser,
  wrapChannelKeyForUser,
} from "@repo/crypto";
import { BadRequestError, ForbiddenError, NotFoundError } from "./app-error";
import { getUserAccountE2eIdentity } from "./account-e2e-identity-service";
import {
  unwrapE2eStoredField,
  wrapE2eStoredField,
} from "./e2e-vault";
import { requireGuildMember, requireGuildPermission } from "./permission-service";

function custodianVaultContext(guildId: string) {
  return `custodian:${guildId}`;
}

function custodianChannelContext(channelId: string) {
  return `custodian-bundle:${channelId}`;
}

function validateWrappedKeyBase64(wrappedKey: string) {
  const trimmed = wrappedKey.trim();
  if (!trimmed) throw new BadRequestError("wrappedKey is required");
  try {
    const bytes = Buffer.from(trimmed, "base64");
    if (bytes.length < 48) {
      throw new BadRequestError("Invalid wrappedKey payload");
    }
  } catch (error) {
    if (error instanceof BadRequestError) throw error;
    throw new BadRequestError("Invalid wrappedKey encoding");
  }
}

export function isServerCustodianEnabled() {
  return process.env.E2EE_SERVER_CUSTODIAN?.trim().toLowerCase() !== "false";
}

export async function ensureGuildE2eCustodian(guildId: string) {
  if (!isServerCustodianEnabled()) return null;

  const guild = await prisma.guild.findUnique({
    where: { id: guildId },
    select: {
      e2eCustodianPublicKey: true,
      e2eCustodianPrivateKey: true,
    },
  });
  if (!guild) return null;

  if (guild.e2eCustodianPublicKey && guild.e2eCustodianPrivateKey) {
    return {
      publicKey: guild.e2eCustodianPublicKey,
      privateKey: unwrapE2eStoredField(
        guild.e2eCustodianPrivateKey,
        custodianVaultContext(guildId),
      ),
    };
  }

  const keypair = await generateIdentityKeyPair();
  const encryptedPrivateKey = wrapE2eStoredField(
    keypair.privateKey,
    custodianVaultContext(guildId),
  );

  await prisma.guild.update({
    where: { id: guildId },
    data: {
      e2eCustodianPublicKey: keypair.publicKey,
      e2eCustodianPrivateKey: encryptedPrivateKey,
    },
  });

  return {
    publicKey: keypair.publicKey,
    privateKey: keypair.privateKey,
  };
}

export async function getGuildE2eCustodianPublicKey(guildId: string) {
  if (!isServerCustodianEnabled()) return null;
  const custodian = await ensureGuildE2eCustodian(guildId);
  return custodian?.publicKey ?? null;
}

export async function channelNeedsCustodianBundle(channelId: string) {
  if (!isServerCustodianEnabled()) return false;

  const bundleCount = await prisma.channelKeyBundle.count({ where: { channelId } });
  if (bundleCount === 0) return false;

  const custodianBundle = await prisma.channelCustodianBundle.findUnique({
    where: { channelId },
    select: { channelId: true },
  });

  return !custodianBundle;
}

export async function storeChannelCustodianBundle(
  userId: string,
  guildId: string,
  channelId: string,
  wrappedKey: string,
) {
  if (!isServerCustodianEnabled()) {
    throw new BadRequestError("Server key custodian is disabled");
  }

  await requireGuildPermission(userId, guildId, Permission.VIEW_CHANNEL, channelId);
  validateWrappedKeyBase64(wrappedKey);

  const ownBundle = await prisma.channelKeyBundle.findFirst({
    where: { channelId, userId },
    select: { channelId: true },
  });
  if (!ownBundle) {
    throw new ForbiddenError("You need channel keys before updating the recovery copy");
  }

  const channel = await prisma.channel.findFirst({
    where: { id: channelId, guildId, e2eEnabled: true },
    select: { id: true },
  });
  if (!channel) throw new NotFoundError("Channel not found");

  await ensureGuildE2eCustodian(guildId);

  const encrypted = wrapE2eStoredField(
    wrappedKey.trim(),
    custodianChannelContext(channelId),
  );

  await prisma.channelCustodianBundle.upsert({
    where: { channelId },
    create: { channelId, wrappedKey: encrypted },
    update: { wrappedKey: encrypted },
  });

  return { ok: true };
}

async function unwrapChannelKeyFromCustodian(
  channelId: string,
  custodian: { publicKey: string; privateKey: string },
) {
  const record = await prisma.channelCustodianBundle.findUnique({
    where: { channelId },
    select: { wrappedKey: true },
  });
  if (!record) return null;

  const wrappedKey = unwrapE2eStoredField(
    record.wrappedKey,
    custodianChannelContext(channelId),
  );

  return unwrapChannelKeyForUser(
    wrappedKey,
    custodian.publicKey,
    custodian.privateKey,
  );
}

function bundleVaultContext(channelId: string, userId: string) {
  return `bundle:${channelId}:${userId}`;
}

/** Create a recovery copy when a member already has keys but the channel never got one. */
export async function tryBackfillChannelCustodianFromMember(
  userId: string,
  guildId: string,
  channelId: string,
) {
  if (!isServerCustodianEnabled()) return false;

  const existing = await prisma.channelCustodianBundle.findUnique({
    where: { channelId },
    select: { channelId: true },
  });
  if (existing) return false;

  const account = await getUserAccountE2eIdentity(userId);
  if (!account) return false;

  const memberBundle = await prisma.channelKeyBundle.findFirst({
    where: { channelId, userId },
    orderBy: { createdAt: "desc" },
    select: { wrappedKey: true },
  });
  if (!memberBundle) return false;

  const wrappedPlain = unwrapE2eStoredField(
    memberBundle.wrappedKey,
    bundleVaultContext(channelId, userId),
  );

  let channelKey: string;
  try {
    channelKey = await unwrapChannelKeyForUser(
      wrappedPlain,
      account.publicKey,
      account.privateKey,
    );
  } catch {
    return false;
  }

  const custodian = await ensureGuildE2eCustodian(guildId);
  if (!custodian) return false;

  const custodianWrapped = await wrapChannelKeyForUser(channelKey, custodian.publicKey);
  const encrypted = wrapE2eStoredField(
    custodianWrapped,
    custodianChannelContext(channelId),
  );

  await prisma.channelCustodianBundle.create({
    data: { channelId, wrappedKey: encrypted },
  });

  return true;
}

/** Issue wrapped channel keys to a member using the guild recovery custodian. */
export async function provisionE2eKeysForMember(userId: string, guildId: string) {
  if (!isServerCustodianEnabled()) return { provisioned: 0 };

  await requireGuildMember(userId, guildId);

  const accountUser = await prisma.user.findUnique({
    where: { id: userId },
    select: { e2eAccountPublicKey: true },
  });
  if (accountUser?.e2eAccountPublicKey) {
    await prisma.userIdentityKey.upsert({
      where: {
        userId_deviceId: { userId, deviceId: "account" },
      },
      create: {
        userId,
        deviceId: "account",
        publicKey: accountUser.e2eAccountPublicKey,
      },
      update: {
        publicKey: accountUser.e2eAccountPublicKey,
        revokedAt: null,
      },
    });
  }

  const custodian = await ensureGuildE2eCustodian(guildId);
  if (!custodian) return { provisioned: 0 };

  const identityKeys = await prisma.userIdentityKey.findMany({
    where: { userId, revokedAt: null },
    select: { deviceId: true, publicKey: true },
  });
  if (identityKeys.length === 0) return { provisioned: 0, pendingIdentity: true };

  const channels = await prisma.channel.findMany({
    where: { guildId, e2eEnabled: true },
    select: { id: true },
  });

  let provisioned = 0;

  for (const channel of channels) {
    const channelKey = await unwrapChannelKeyFromCustodian(channel.id, custodian);
    if (!channelKey) continue;

    for (const identity of identityKeys) {
      const wrappedKey = await wrapChannelKeyForUser(channelKey, identity.publicKey);
      const encrypted = wrapE2eStoredField(
        wrappedKey,
        `bundle:${channel.id}:${userId}`,
      );

      await prisma.channelKeyBundle.upsert({
        where: {
          channelId_userId_deviceId: {
            channelId: channel.id,
            userId,
            deviceId: identity.deviceId,
          },
        },
        create: {
          channelId: channel.id,
          userId,
          deviceId: identity.deviceId,
          wrappedKey: encrypted,
        },
        update: { wrappedKey: encrypted },
      });
      provisioned += 1;
    }
  }

  return { provisioned };
}

export async function provisionE2eKeysForUserGuilds(userId: string) {
  const memberships = await prisma.guildMember.findMany({
    where: { userId },
    select: { guildId: true },
  });

  let total = 0;
  for (const { guildId } of memberships) {
    const result = await provisionE2eKeysForMember(userId, guildId);
    total += result.provisioned;
  }
  return { provisioned: total };
}

export async function getGuildE2eProvisionStatus(actorId: string, guildId: string) {
  await requireGuildPermission(actorId, guildId, Permission.MANAGE_GUILD);

  const custodianEnabled = isServerCustodianEnabled();
  const custodian = custodianEnabled ? await ensureGuildE2eCustodian(guildId) : null;

  const [memberCount, membersWithIdentityKeys, channels] = await Promise.all([
    prisma.guildMember.count({ where: { guildId } }),
    prisma.userIdentityKey
      .findMany({
        where: {
          revokedAt: null,
          user: { guildMembers: { some: { guildId } } },
        },
        select: { userId: true },
        distinct: ["userId"],
      })
      .then((rows) => rows.length),
    prisma.channel.findMany({
      where: { guildId, e2eEnabled: true },
      select: {
        id: true,
        name: true,
        custodianBundle: { select: { channelId: true } },
        _count: { select: { keyBundles: true } },
      },
      orderBy: { position: "asc" },
    }),
  ]);

  return {
    custodianEnabled,
    custodianReady: Boolean(custodian),
    memberCount,
    membersWithIdentityKeys,
    channels: channels.map((channel) => ({
      id: channel.id,
      name: channel.name,
      hasRecoveryCopy: Boolean(channel.custodianBundle),
      hasKeys: channel._count.keyBundles > 0,
    })),
  };
}

/** Issue wrapped channel keys to every member who has registered identity keys. */
export async function provisionAllGuildE2eKeys(actorId: string, guildId: string) {
  await requireGuildPermission(actorId, guildId, Permission.MANAGE_GUILD);

  if (!isServerCustodianEnabled()) {
    throw new BadRequestError("Server key custodian is disabled");
  }

  await ensureGuildE2eCustodian(guildId);

  const members = await prisma.guildMember.findMany({
    where: { guildId },
    select: { userId: true },
  });

  let provisioned = 0;
  let membersPendingIdentity = 0;

  for (const { userId } of members) {
    const result = await provisionE2eKeysForMember(userId, guildId);
    provisioned += result.provisioned;
    if (result.pendingIdentity) membersPendingIdentity += 1;
  }

  const channelsWithoutRecovery = await prisma.channel.findMany({
    where: {
      guildId,
      e2eEnabled: true,
      custodianBundle: null,
      keyBundles: { some: {} },
    },
    select: { id: true, name: true },
    orderBy: { position: "asc" },
  });

  return {
    provisioned,
    membersProcessed: members.length,
    membersPendingIdentity,
    channelsWithoutRecovery,
  };
}
