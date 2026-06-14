import { NextResponse } from "next/server";
import { checkRateLimit, registerSchema } from "@repo/shared";
import { isUniqueViolation, registerUser, writeAuditLog } from "@repo/server";

function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() ?? "unknown";
  return "unknown";
}

export async function POST(request: Request) {
  const ipLimit = checkRateLimit(`register:${getClientIp(request)}`, 5, 60_000);
  if (!ipLimit.allowed) {
    return NextResponse.json(
      { error: "Too many requests" },
      {
        status: 429,
        headers: {
          "Retry-After": String(Math.ceil((ipLimit.retryAfterMs ?? 0) / 1000)),
        },
      },
    );
  }

  try {
    const body = await request.json();
    const parsed = registerSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid input", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const user = await registerUser(parsed.data);

    await writeAuditLog({
      actorId: user.id,
      action: "USER_REGISTER",
      targetType: "user",
      targetId: user.id,
      ip: request.headers.get("x-forwarded-for") ?? undefined,
    });

    return NextResponse.json({ user }, { status: 201 });
  } catch (error) {
    if (isUniqueViolation(error)) {
      return NextResponse.json(
        { error: "Email or username already taken" },
        { status: 409 },
      );
    }

    return NextResponse.json({ error: "Registration failed" }, { status: 500 });
  }
}
