import { prisma } from "@repo/db";
import { randomUUID } from "node:crypto";
import { BadRequestError, ForbiddenError, NotFoundError, UnauthorizedError } from "./app-error";
import { writeAuditLog } from "./auth-service";
import { invalidateGatewayUserSafe } from "./gateway-service";
import { hashToken } from "./password";
import type { ClientRequestMeta } from "./request-meta";
import { assertPlatformAdmin } from "./user-admin-service";

const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const TOUCH_INTERVAL_MS = 60_000;

const lastTouchAt = new Map<string, number>();

export type AuthSessionSummary = {
  id: string;
  createdAt: Date;
  expiresAt: Date;
  lastActiveAt: Date;
  ip: string | null;
  userAgent: string | null;
  browserName: string | null;
  osName: string | null;
  country: string | null;
  e2eFingerprint: string | null;
  durationMs: number;
};

function sessionExpiresAt() {
  return new Date(Date.now() + SESSION_MAX_AGE_MS);
}

function summarizeSession(session: {
  id: string;
  createdAt: Date;
  expiresAt: Date;
  lastActiveAt: Date;
  ip: string | null;
  userAgent: string | null;
  browserName: string | null;
  osName: string | null;
  country: string | null;
  e2eFingerprint: string | null;
}): AuthSessionSummary {
  const durationMs = Math.max(
    0,
    session.lastActiveAt.getTime() - session.createdAt.getTime(),
  );

  return {
    ...session,
    durationMs,
  };
}

export async function createAuthSession(
  userId: string,
  meta?: Partial<ClientRequestMeta>,
) {
  const rawToken = randomUUID();
  const tokenHash = hashToken(rawToken);
  const now = new Date();

  const session = await prisma.session.create({
    data: {
      userId,
      tokenHash,
      expiresAt: sessionExpiresAt(),
      ip: meta?.ip?.slice(0, 45) ?? null,
      userAgent: meta?.userAgent?.slice(0, 512) ?? null,
      browserName: meta?.browserName?.slice(0, 64) ?? null,
      osName: meta?.osName?.slice(0, 64) ?? null,
      country: meta?.country?.slice(0, 8) ?? null,
      lastActiveAt: now,
    },
    select: { id: true, expiresAt: true },
  });

  lastTouchAt.set(session.id, now.getTime());
  return session;
}

/** Record activity and backfill client metadata on first authenticated request. */
export async function touchAuthSession(
  sessionId: string,
  userId: string,
  meta?: Partial<ClientRequestMeta>,
) {
  const now = Date.now();
  const previous = lastTouchAt.get(sessionId) ?? 0;
  if (now - previous < TOUCH_INTERVAL_MS) return;

  const existing = await prisma.session.findFirst({
    where: { id: sessionId, userId },
    select: {
      ip: true,
      userAgent: true,
      browserName: true,
      osName: true,
      country: true,
    },
  });
  if (!existing) return;

  lastTouchAt.set(sessionId, now);

  await prisma.session.update({
    where: { id: sessionId },
    data: {
      lastActiveAt: new Date(now),
      ip: existing.ip ?? meta?.ip?.slice(0, 45) ?? null,
      userAgent: existing.userAgent ?? meta?.userAgent?.slice(0, 512) ?? null,
      browserName: existing.browserName ?? meta?.browserName?.slice(0, 64) ?? null,
      osName: existing.osName ?? meta?.osName?.slice(0, 64) ?? null,
      country: existing.country ?? meta?.country?.slice(0, 8) ?? null,
    },
  });
}

export async function isAuthSessionValid(sessionId: string, userId: string) {
  const session = await prisma.session.findFirst({
    where: { id: sessionId, userId },
    select: { expiresAt: true },
  });
  if (!session) return false;
  if (session.expiresAt <= new Date()) {
    await prisma.session.delete({ where: { id: sessionId } }).catch(() => undefined);
    lastTouchAt.delete(sessionId);
    return false;
  }
  return true;
}

export async function assertAuthSessionActive(sessionId: string, userId: string) {
  const valid = await isAuthSessionValid(sessionId, userId);
  if (!valid) throw new UnauthorizedError("Session revoked or expired");
}

export async function listAuthSessions(userId: string) {
  await purgeExpiredSessions(userId);

  const sessions = await prisma.session.findMany({
    where: { userId },
    orderBy: { lastActiveAt: "desc" },
    select: {
      id: true,
      createdAt: true,
      expiresAt: true,
      lastActiveAt: true,
      ip: true,
      userAgent: true,
      browserName: true,
      osName: true,
      country: true,
      e2eFingerprint: true,
    },
  });

  return sessions.map(summarizeSession);
}

async function purgeExpiredSessions(userId?: string) {
  await prisma.session.deleteMany({
    where: {
      expiresAt: { lte: new Date() },
      ...(userId ? { userId } : {}),
    },
  });
}

async function revokeSessionsForUser(
  userId: string,
  options?: { exceptSessionId?: string },
) {
  const sessions = await prisma.session.findMany({
    where: {
      userId,
      ...(options?.exceptSessionId ? { id: { not: options.exceptSessionId } } : {}),
    },
    select: { id: true },
  });

  await prisma.session.deleteMany({
    where: {
      userId,
      ...(options?.exceptSessionId ? { id: { not: options.exceptSessionId } } : {}),
    },
  });

  for (const session of sessions) {
    lastTouchAt.delete(session.id);
    const { revokeIdentityKeysForSession } = await import("./e2e-service");
    await revokeIdentityKeysForSession(userId, session.id);
  }

  invalidateGatewayUserSafe(userId);
}

export async function revokeAuthSession(
  actorId: string,
  sessionId: string,
  options?: { asAdmin?: boolean },
) {
  const session = await prisma.session.findUnique({
    where: { id: sessionId },
    select: { id: true, userId: true },
  });
  if (!session) throw new NotFoundError("Session not found");

  if (session.userId !== actorId) {
    if (!options?.asAdmin) throw new ForbiddenError("Cannot revoke another user's session");
    await assertPlatformAdmin(actorId);
  }

  await prisma.session.delete({ where: { id: sessionId } });
  lastTouchAt.delete(sessionId);

  const { revokeIdentityKeysForSession } = await import("./e2e-service");
  await revokeIdentityKeysForSession(session.userId, sessionId);

  invalidateGatewayUserSafe(session.userId);

  await writeAuditLog({
    actorId,
    action: "session.revoke",
    targetType: "user",
    targetId: session.userId,
    metadata: JSON.stringify({ sessionId }),
  });

  return { userId: session.userId, sessionId };
}

export async function revokeAllAuthSessions(
  actorId: string,
  targetUserId: string,
  options?: { exceptSessionId?: string; asAdmin?: boolean },
) {
  if (targetUserId !== actorId) {
    if (!options?.asAdmin) throw new ForbiddenError("Cannot revoke another user's sessions");
    await assertPlatformAdmin(actorId);
  }

  if (targetUserId === actorId && options?.exceptSessionId) {
    const ownSession = await prisma.session.findFirst({
      where: { id: options.exceptSessionId, userId: actorId },
      select: { id: true },
    });
    if (!ownSession) throw new BadRequestError("Invalid current session");
  }

  const toRevoke = await prisma.session.findMany({
    where: {
      userId: targetUserId,
      ...(options?.exceptSessionId ? { id: { not: options.exceptSessionId } } : {}),
    },
    select: { id: true },
  });

  const deleted = await prisma.session.deleteMany({
    where: {
      userId: targetUserId,
      ...(options?.exceptSessionId ? { id: { not: options.exceptSessionId } } : {}),
    },
  });

  for (const session of toRevoke) {
    lastTouchAt.delete(session.id);
    const { revokeIdentityKeysForSession } = await import("./e2e-service");
    await revokeIdentityKeysForSession(targetUserId, session.id);
  }

  invalidateGatewayUserSafe(targetUserId);

  await writeAuditLog({
    actorId,
    action: "session.revoke_all",
    targetType: "user",
    targetId: targetUserId,
    metadata: JSON.stringify({
      count: deleted.count,
      exceptSessionId: options?.exceptSessionId ?? null,
    }),
  });

  return { revokedCount: deleted.count };
}

/** Revoke every session when credentials change (breach response). */
export async function revokeAllAuthSessionsOnCredentialChange(userId: string) {
  await revokeSessionsForUser(userId);
  await prisma.userIdentityKey.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  await writeAuditLog({
    actorId: userId,
    action: "session.revoke_all",
    targetType: "user",
    targetId: userId,
    metadata: JSON.stringify({ reason: "credential_change" }),
  });
}
