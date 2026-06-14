import { prisma } from "@repo/db";
import { BadRequestError, ForbiddenError } from "./app-error";
import {
  publicKeyFingerprint,
  unwrapE2eStoredField,
  wrapE2eStoredField,
} from "./e2e-vault";
import { provisionE2eKeysForUserGuilds } from "./e2e-custodian-service";
import { publishGatewayEventSafe } from "./gateway-service";

export const ACCOUNT_E2E_DEVICE_ID = "account";

const X25519_PUBLIC_KEY_BYTES = 32;
const X25519_PRIVATE_KEY_BYTES = 32;

function accountIdentityVaultContext(userId: string) {
  return `account-identity:${userId}`;
}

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

function validatePrivateKeyBase64(privateKey: string) {
  try {
    const bytes = Buffer.from(privateKey.trim(), "base64");
    if (bytes.length !== X25519_PRIVATE_KEY_BYTES) {
      throw new BadRequestError(
        "privateKey must be a 32-byte X25519 key (base64-encoded)",
      );
    }
  } catch (error) {
    if (error instanceof BadRequestError) throw error;
    throw new BadRequestError("Invalid privateKey encoding");
  }
}

async function notifyE2eKeysRequested(userId: string) {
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

async function touchSessionFingerprint(
  userId: string,
  authSessionId: string,
  fingerprint: string,
) {
  const session = await prisma.session.findFirst({
    where: { id: authSessionId, userId },
    select: { id: true },
  });
  if (!session) {
    throw new ForbiddenError("Invalid auth session for encryption sync");
  }

  await prisma.session.update({
    where: { id: authSessionId },
    data: { e2eFingerprint: fingerprint },
  });
}

/** Load the account encryption identity for an authenticated user. */
export async function getUserAccountE2eIdentity(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      username: true,
      e2eAccountPublicKey: true,
      e2eAccountPrivateKey: true,
      e2eAccountFingerprint: true,
      e2eAccountUpdatedAt: true,
    },
  });

  if (!user?.e2eAccountPublicKey || !user.e2eAccountPrivateKey) {
    return null;
  }

  const privateKey = unwrapE2eStoredField(
    user.e2eAccountPrivateKey,
    accountIdentityVaultContext(userId),
  );

  return {
    deviceId: ACCOUNT_E2E_DEVICE_ID,
    username: user.username,
    publicKey: user.e2eAccountPublicKey,
    privateKey,
    fingerprint:
      user.e2eAccountFingerprint ?? publicKeyFingerprint(user.e2eAccountPublicKey),
    updatedAt: user.e2eAccountUpdatedAt?.toISOString() ?? null,
  };
}

/** Persist the account encryption identity encrypted at rest on the server. */
export async function storeUserAccountE2eIdentity(
  userId: string,
  authSessionId: string,
  publicKey: string,
  privateKey: string,
) {
  if (!publicKey.trim() || !privateKey.trim()) {
    throw new BadRequestError("publicKey and privateKey are required");
  }

  validatePublicKeyBase64(publicKey);
  validatePrivateKeyBase64(privateKey);

  const trimmedPublicKey = publicKey.trim();
  const trimmedPrivateKey = privateKey.trim();
  const fingerprint = publicKeyFingerprint(trimmedPublicKey);
  const encryptedPrivateKey = wrapE2eStoredField(
    trimmedPrivateKey,
    accountIdentityVaultContext(userId),
  );

  const user = await prisma.user.update({
    where: { id: userId },
    data: {
      e2eAccountPublicKey: trimmedPublicKey,
      e2eAccountPrivateKey: encryptedPrivateKey,
      e2eAccountFingerprint: fingerprint,
      e2eAccountUpdatedAt: new Date(),
    },
    select: { username: true },
  });

  await prisma.userIdentityKey.upsert({
    where: {
      userId_deviceId: { userId, deviceId: ACCOUNT_E2E_DEVICE_ID },
    },
    create: {
      userId,
      deviceId: ACCOUNT_E2E_DEVICE_ID,
      publicKey: trimmedPublicKey,
    },
    update: {
      publicKey: trimmedPublicKey,
      revokedAt: null,
    },
  });

  await prisma.userIdentityKey.updateMany({
    where: {
      userId,
      deviceId: { not: ACCOUNT_E2E_DEVICE_ID },
      revokedAt: null,
    },
    data: { revokedAt: new Date() },
  });

  await touchSessionFingerprint(userId, authSessionId, fingerprint);
  await notifyE2eKeysRequested(userId);
  await provisionMyE2eKeys(userId);

  return {
    deviceId: ACCOUNT_E2E_DEVICE_ID,
    username: user.username,
    publicKey: trimmedPublicKey,
    fingerprint,
  };
}

/** Keep session metadata in sync without changing the account identity. */
export async function syncAccountE2eIdentitySession(
  userId: string,
  authSessionId: string,
) {
  const identity = await getUserAccountE2eIdentity(userId);
  if (!identity) return null;

  await ensureUserIdentityKeyRegistered(userId);
  await touchSessionFingerprint(userId, authSessionId, identity.fingerprint);
  await provisionMyE2eKeys(userId);

  return {
    deviceId: identity.deviceId,
    username: identity.username,
    publicKey: identity.publicKey,
    fingerprint: identity.fingerprint,
  };
}

export function accountE2eDeviceId() {
  return ACCOUNT_E2E_DEVICE_ID;
}

/** Ensure user_identity_keys matches the account identity row (needed for custodian provision). */
export async function ensureUserIdentityKeyRegistered(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { e2eAccountPublicKey: true },
  });
  if (!user?.e2eAccountPublicKey) return false;

  await prisma.userIdentityKey.upsert({
    where: {
      userId_deviceId: { userId, deviceId: ACCOUNT_E2E_DEVICE_ID },
    },
    create: {
      userId,
      deviceId: ACCOUNT_E2E_DEVICE_ID,
      publicKey: user.e2eAccountPublicKey,
    },
    update: {
      publicKey: user.e2eAccountPublicKey,
      revokedAt: null,
    },
  });

  return true;
}

/** Issue channel keys from the server custodian for every guild this user belongs to. */
export async function provisionMyE2eKeys(userId: string) {
  if (!(await ensureUserIdentityKeyRegistered(userId))) {
    return { provisioned: 0, pendingIdentity: true };
  }

  return provisionE2eKeysForUserGuilds(userId);
}
