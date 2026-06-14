import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { AppError, TooManyRequestsError } from "@repo/server";
import { isUniqueViolation } from "@repo/server";
import { getSession } from "@/lib/session";
import { UnauthorizedError } from "@repo/server";

export function json(data: unknown, init?: ResponseInit) {
  return NextResponse.json(serialize(data), init);
}

export type Serialize<T> = T extends bigint
  ? string
  : T extends Date
    ? string
    : T extends Array<infer U>
      ? Serialize<U>[]
      : T extends object
        ? { [K in keyof T]: Serialize<T[K]> }
        : T;

export function serialize<T>(value: T): Serialize<T> {
  return JSON.parse(
    JSON.stringify(value, (_key, current) =>
      typeof current === "bigint" ? current.toString() : current,
    ),
  ) as Serialize<T>;
}

export async function requireApiUser() {
  const session = await getSession();
  const userId = session?.user?.id;
  const authSessionId = session?.user?.authSessionId;
  if (!userId || !authSessionId) throw new UnauthorizedError();

  const { assertAuthSessionActive, touchAuthSession, clientMetaFromHeaders } =
    await import("@repo/server");
  await assertAuthSessionActive(authSessionId, userId);
  await touchAuthSession(
    authSessionId,
    userId,
    clientMetaFromHeaders(await headers()),
  );

  return {
    session,
    userId,
    authSessionId,
    isAdmin: session.user.isAdmin ?? false,
  };
}

export function handleApiError(error: unknown) {
  if (error instanceof TooManyRequestsError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      {
        status: error.status,
        headers:
          error.retryAfterMs !== undefined
            ? { "Retry-After": String(Math.ceil(error.retryAfterMs / 1000)) }
            : undefined,
      },
    );
  }

  if (error instanceof AppError) {
    return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
  }

  if (isUniqueViolation(error)) {
    return NextResponse.json({ error: "Already exists" }, { status: 409 });
  }

  console.error(error);
  return NextResponse.json({ error: "Internal server error" }, { status: 500 });
}
