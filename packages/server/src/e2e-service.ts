import { prisma } from "@repo/db";
import { Permission } from "@repo/permissions";
import { unwrapChannelKeyForUser, wrapChannelKeyForUser } from "@repo/crypto";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "./app-error";
import {
  publicKeyFingerprint,
  unwrapE2eStoredField,
  wrapE2eStoredField,
} from "./e2e-vault";
import { publishGatewayEventSafe } from "./gateway-service";
import {
  channelNeedsCustodianBundle,
  getGuildE2eCustodianPublicKey,
  provisionE2eKeysForMember,
  tryBackfillChannelCustodianFromMember,
} from "./e2e-custodian-service";
import {
  ACCOUNT_E2E_DEVICE_ID,
  ensureUserIdentityKeyRegistered,
  getUserAccountE2eIdentity,
  storeUserAccountE2eIdentity,
  syncAccountE2eIdentitySession,
} from "./account-e2e-identity-service";
import { requireGuildMember, requireGuildPermission } from "./permission-service";

const X25519_PUBLIC_KEY_BYTES = 32;

function validatePublicKeyBase64(publicKey: string) {
  try {
    const bytes = Buffer.from(publicKey.trim(), "base64");
    if (bytes.length !== X25519_PUBLIC_KEY_BYTES) {
      throw new BadRequestError(
        "publicKey must be a 32-byte X25519 key (base64-encoded)",
      );
    }
  } catch (error) {
    if (error instanceof BadRequestError) throw error;
    throw new BadRequestError("Invalid publicKey encoding");
  }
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

function vaultContext(channelId: string, userId: string) {
  return `bundle:${channelId}:${userId}`;
}

function decryptWrappedKey(stored: string, channelId: string, userId: string): string {
  return unwrapE2eStoredField(stored, vaultContext(channelId, userId));
}

function encryptWrappedKey(plain: string, channelId: string, userId: string): string {
  return wrapE2eStoredField(plain, vaultContext(channelId, userId));
}

/** Copy an existing per-device bundle to the account device when keys match. */
async function ensureAccountChannelBundle(
  userId: string,
  guildId: string,
  channelId: string,
  deviceId: string,
) {
  if (deviceId.trim() !== ACCOUNT_E2E_DEVICE_ID) return null;

  const account = await getUserAccountE2eIdentity(userId);
  if (!account) return null;

  const existing = await prisma.channelKeyBundle.findUnique({
    where: {
      channelId_userId_deviceId: {
        channelId,
        userId,
        deviceId: ACCOUNT_E2E_DEVICE_ID,
      },
    },
    select: { wrappedKey: true, createdAt: true },
  });
  if (existing) return existing;

  const legacy = await prisma.channelKeyBundle.findFirst({
    where: { channelId, userId, deviceId: { not: ACCOUNT_E2E_DEVICE_ID } },
    orderBy: { createdAt: "desc" },
    select: { wrappedKey: true, createdAt: true },
  });
  if (!legacy) return null;

  const wrappedPlain = decryptWrappedKey(legacy.wrappedKey, channelId, userId);
  let channelKey: string;
  try {
    channelKey = await unwrapChannelKeyForUser(
      wrappedPlain,
      account.publicKey,
      account.privateKey,
    );
  } catch {
    return null;
  }

  const accountWrapped = await wrapChannelKeyForUser(channelKey, account.publicKey);
  const encrypted = encryptWrappedKey(accountWrapped, channelId, userId);

  return prisma.channelKeyBundle.upsert({
    where: {
      channelId_userId_deviceId: {
        channelId,
        userId,
        deviceId: ACCOUNT_E2E_DEVICE_ID,
      },
    },
    create: {
      channelId,
      userId,
      deviceId: ACCOUNT_E2E_DEVICE_ID,
      wrappedKey: encrypted,
    },
    update: { wrappedKey: encrypted },
    select: { wrappedKey: true, createdAt: true },
  });
}

export async function registerIdentityKey(
  userId: string,
  authSessionId: string,
  _deviceId: string,
  publicKey: string,
  privateKey?: string,
) {
  if (privateKey?.trim()) {
    return storeUserAccountE2eIdentity(userId, authSessionId, publicKey, privateKey);
  }

  const synced = await syncAccountE2eIdentitySession(userId, authSessionId);
  if (synced) return synced;

  throw new BadRequestError("Account encryption identity not found — privateKey is required");
}

/** Account keys persist across sessions; revoking a login does not rotate encryption keys. */
export async function revokeIdentityKeysForSession(_userId: string, _authSessionId: string) {
  return;
}

export async function notifyE2eKeysRequested(userId: string) {
  const memberships = await prisma.guildMember.findMany({
    where: { userId },
    select: { guildId: true },
  });

  for (const { guildId } of memberships) {
    publishGatewayEventSafe(guildId, {
      t: "E2E_KEYS_REQUESTED",
      d: { guildId, userId },
    });
  }
}

export async function requestE2eKeyShare(userId: string, guildId: string) {
  await requireGuildMember(userId, guildId);

  const provisioned = await provisionE2eKeysForMember(userId, guildId);
  if (provisioned.provisioned > 0) {
    return;
  }

  publishGatewayEventSafe(guildId, {
    t: "E2E_KEYS_REQUESTED",
    d: { guildId, userId },
  });
}

export async function listGuildMemberPublicKeys(userId: string, guildId: string) {
  await requireGuildMember(userId, guildId);

  const members = await prisma.guildMember.findMany({
    where: { guildId },
    select: { userId: true },
  });
  const memberIds = members.map((member) => member.userId);
  if (memberIds.length === 0) return [];

  const keys = await prisma.userIdentityKey.findMany({
    where: { userId: { in: memberIds }, revokedAt: null },
    orderBy: [{ userId: "asc" }, { createdAt: "desc" }],
    select: { userId: true, deviceId: true, publicKey: true },
  });

  return keys.map((key) => ({
    userId: key.userId,
    deviceId: key.deviceId,
    publicKey: key.publicKey,
    fingerprint: publicKeyFingerprint(key.publicKey),
  }));
}

export async function listGuildE2eChannels(userId: string, guildId: string) {
  await requireGuildMember(userId, guildId);

  return prisma.channel.findMany({
    where: { guildId, e2eEnabled: true },
    select: { id: true, type: true },
    orderBy: { position: "asc" },
  });
}

export async function getChannelKeyBundle(
  userId: string,
  guildId: string,
  channelId: string,
  deviceId: string,
) {
  if (!deviceId.trim()) {
    throw new BadRequestError("deviceId is required");
  }

  await requireGuildPermission(userId, guildId, Permission.VIEW_CHANNEL, channelId);

  const channel = await prisma.channel.findFirst({
    where: { id: channelId, guildId },
    select: { id: true, e2eEnabled: true },
  });
  if (!channel) throw new NotFoundError("Channel not found");

  const bundleCount = await prisma.channelKeyBundle.count({ where: { channelId } });

  let bundle = await prisma.channelKeyBundle.findUnique({
    where: {
      channelId_userId_deviceId: { channelId, userId, deviceId: deviceId.trim() },
    },
    select: { wrappedKey: true, createdAt: true },
  });

  if (!bundle && bundleCount > 0) {
    await ensureUserIdentityKeyRegistered(userId);
    bundle =
      (await ensureAccountChannelBundle(userId, guildId, channelId, deviceId.trim())) ??
      bundle;
    await tryBackfillChannelCustodianFromMember(userId, guildId, channelId);
    await provisionE2eKeysForMember(userId, guildId);
    bundle =
      (await prisma.channelKeyBundle.findUnique({
        where: {
          channelId_userId_deviceId: { channelId, userId, deviceId: deviceId.trim() },
        },
        select: { wrappedKey: true, createdAt: true },
      })) ?? bundle;
  }

  const [custodianPublicKey, needsCustodianBundle] = await Promise.all([
    getGuildE2eCustodianPublicKey(guildId),
    channelNeedsCustodianBundle(channelId),
  ]);

  return {
    e2eEnabled: channel.e2eEnabled,
    wrappedKey: bundle ? decryptWrappedKey(bundle.wrappedKey, channelId, userId) : null,
    bootstrapAllowed: bundleCount === 0,
    hasChannelKeys: bundleCount > 0,
    custodianPublicKey,
    needsCustodianBundle,
  };
}

export async function upsertChannelKeyBundles(
  userId: string,
  guildId: string,
  channelId: string,
  bundles: { userId: string; deviceId: string; wrappedKey: string }[],
) {
  await requireGuildPermission(userId, guildId, Permission.VIEW_CHANNEL, channelId);

  const channel = await prisma.channel.findFirst({
    where: { id: channelId, guildId },
    select: { id: true, e2eEnabled: true },
  });
  if (!channel) throw new NotFoundError("Channel not found");
  if (!channel.e2eEnabled) {
    throw new BadRequestError("E2EE is not enabled for this channel");
  }

  const ownBundle = await prisma.channelKeyBundle.findFirst({
    where: { channelId, userId },
  });
  if (!ownBundle) {
    throw new ForbiddenError("You need channel keys before distributing to others");
  }

  const memberIds = new Set(
    (
      await prisma.guildMember.findMany({
        where: { guildId },
        select: { userId: true },
      })
    ).map((member) => member.userId),
  );

  const registeredKeys = await prisma.userIdentityKey.findMany({
    where: { userId: { in: [...memberIds] }, revokedAt: null },
    select: { userId: true, deviceId: true },
  });
  const registeredDeviceIds = new Set(
    registeredKeys.map((key) => `${key.userId}:${key.deviceId}`),
  );

  const valid = bundles.filter(
    (bundle) =>
      memberIds.has(bundle.userId) &&
      bundle.userId !== userId &&
      bundle.deviceId.trim().length > 0 &&
      bundle.wrappedKey.trim().length > 0 &&
      registeredDeviceIds.has(`${bundle.userId}:${bundle.deviceId.trim()}`),
  );

  if (valid.length === 0) {
    throw new BadRequestError("No valid key bundles to store");
  }

  let stored = 0;

  for (const bundle of valid) {
    validateWrappedKeyBase64(bundle.wrappedKey);
    const targetDeviceId = bundle.deviceId.trim();
    const encrypted = wrapE2eStoredField(
      bundle.wrappedKey.trim(),
      vaultContext(channelId, bundle.userId),
    );

    await prisma.channelKeyBundle.upsert({
      where: {
        channelId_userId_deviceId: {
          channelId,
          userId: bundle.userId,
          deviceId: targetDeviceId,
        },
      },
      create: {
        channelId,
        userId: bundle.userId,
        deviceId: targetDeviceId,
        wrappedKey: encrypted,
      },
      update: { wrappedKey: encrypted },
    });
    stored += 1;
  }

  return { stored };
}

export async function storeOwnChannelKeyBundle(
  userId: string,
  guildId: string,
  channelId: string,
  deviceId: string,
  wrappedKey: string,
) {
  if (!deviceId.trim()) {
    throw new BadRequestError("deviceId is required");
  }

  await requireGuildPermission(userId, guildId, Permission.VIEW_CHANNEL, channelId);
  validateWrappedKeyBase64(wrappedKey);

  const channel = await prisma.channel.findFirst({
    where: { id: channelId, guildId },
    select: { id: true, e2eEnabled: true },
  });
  if (!channel) throw new NotFoundError("Channel not found");
  if (!channel.e2eEnabled) {
    throw new BadRequestError("E2EE is not enabled for this channel");
  }

  const trimmedDeviceId = deviceId.trim();
  const encryptedKey = wrapE2eStoredField(wrappedKey.trim(), vaultContext(channelId, userId));

  const ownBundle = await prisma.channelKeyBundle.findUnique({
    where: {
      channelId_userId_deviceId: {
        channelId,
        userId,
        deviceId: trimmedDeviceId,
      },
    },
  });

  if (ownBundle) {
    await prisma.channelKeyBundle.update({
      where: {
        channelId_userId_deviceId: {
          channelId,
          userId,
          deviceId: trimmedDeviceId,
        },
      },
      data: { wrappedKey: encryptedKey },
    });
    return { ok: true, bootstrapped: false };
  }

  const existingCount = await prisma.channelKeyBundle.count({ where: { channelId } });
  if (existingCount > 0) {
    throw new ConflictError(
      "Channel encryption is already set up. Wait for another member to share keys with you.",
      "CHANNEL_KEYS_EXIST",
    );
  }

  try {
    await prisma.$transaction(async (tx) => {
      const count = await tx.channelKeyBundle.count({ where: { channelId } });
      if (count > 0) {
        throw new ConflictError(
          "Another member initialized encryption first — refresh to receive your key.",
          "BOOTSTRAP_RACE",
        );
      }
      await tx.channelKeyBundle.create({
        data: {
          channelId,
          userId,
          deviceId: trimmedDeviceId,
          wrappedKey: encryptedKey,
        },
      });
    });
  } catch (error) {
    if (error instanceof ConflictError) throw error;
    throw new ConflictError(
      "Another member initialized encryption first — refresh to receive your key.",
      "BOOTSTRAP_RACE",
    );
  }

  return { ok: true, bootstrapped: true };
}
