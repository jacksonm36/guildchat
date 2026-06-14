import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "@/lib/auth.config";
import { buildContentSecurityPolicy, createCspNonce } from "@/lib/csp";
import { checkRateLimit } from "@repo/shared";

const { auth } = NextAuth(authConfig);

function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() ?? "unknown";
  return "unknown";
}

function rateLimitResponse(retryAfterMs?: number) {
  return new Response(JSON.stringify({ error: "Too many requests" }), {
    status: 429,
    headers: {
      "Content-Type": "application/json",
      ...(retryAfterMs !== undefined
        ? { "Retry-After": String(Math.ceil(retryAfterMs / 1000)) }
        : {}),
    },
  });
}

function withSecurityHeaders(response: NextResponse, nonce: string) {
  const isDev = process.env.NODE_ENV === "development";
  response.headers.set(
    "Content-Security-Policy",
    buildContentSecurityPolicy(nonce, isDev),
  );
  return response;
}

function continueRequest(req: Request, nonce: string) {
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-nonce", nonce);
  return withSecurityHeaders(
    NextResponse.next({ request: { headers: requestHeaders } }),
    nonce,
  );
}

export default auth((req) => {
  const nonce = createCspNonce();
  const path = req.nextUrl.pathname;

  if (
    req.method === "POST" &&
    (path.startsWith("/api/auth/") || path === "/api/v1/auth/register")
  ) {
    const result = checkRateLimit(`auth:${getClientIp(req)}`, 10, 60_000);
    if (!result.allowed) {
      return rateLimitResponse(result.retryAfterMs);
    }
  }

  const isLoggedIn = !!req.auth?.user?.id && !!req.auth.user.authSessionId;
  const isApp = path.startsWith("/app");
  const isAuthPage = path.startsWith("/login") || path.startsWith("/register");

  if (isApp && !isLoggedIn) {
    return withSecurityHeaders(
      NextResponse.redirect(new URL("/login", req.url)),
      nonce,
    );
  }

  if (isLoggedIn && isAuthPage) {
    return withSecurityHeaders(
      NextResponse.redirect(new URL("/app", req.url)),
      nonce,
    );
  }

  return continueRequest(req, nonce);
});

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|_next/webpack-hmr|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
