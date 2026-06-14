import path from "node:path";
import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-DNS-Prefetch-Control", value: "on" },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(self), microphone=(self), geolocation=()",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
];

/** Avoid stale HTML/API responses behind Traefik or the browser. */
const noStoreHeaders = [
  { key: "Cache-Control", value: "no-store, no-cache, must-revalidate" },
  { key: "Pragma", value: "no-cache" },
];

function parseAllowedDevOrigins() {
  const raw =
    process.env.ALLOWED_DEV_ORIGINS ??
    process.env.NEXTAUTH_URL ??
    "";
  const origins = new Set<string>();
  for (const entry of raw.split(",")) {
    const value = entry.trim();
    if (!value) continue;
    try {
      const url = new URL(value);
      origins.add(url.host);
      origins.add(url.hostname);
    } catch {
      origins.add(value);
    }
  }
  return [...origins];
}

const allowedDevOrigins = parseAllowedDevOrigins();

const nextConfig: NextConfig = {
  ...(allowedDevOrigins.length > 0 ? { allowedDevOrigins } : {}),
  turbopack: {
    root: path.resolve(process.cwd(), "../.."),
  },
  output: "standalone",
  transpilePackages: [
    "@repo/server",
    "@repo/db",
    "@repo/shared",
    "@repo/permissions",
    "@repo/crypto",
  ],
  serverExternalPackages: ["argon2", "@prisma/client", "livekit-server-sdk"],
  async headers() {
    return [
      { source: "/(.*)", headers: [...securityHeaders, ...noStoreHeaders] },
    ];
  },
};

export default nextConfig;
