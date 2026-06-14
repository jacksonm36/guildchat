function parseConnectOrigins(): string[] {
  const extra = process.env.CSP_CONNECT_SRC_EXTRA ?? "";
  const origins: string[] = ["'self'"];
  for (const entry of extra.split(",")) {
    const value = entry.trim();
    if (value) origins.push(value);
  }
  const livekit = process.env.LIVEKIT_URL?.trim();
  if (livekit) {
    try {
      const url = new URL(livekit.replace(/^ws/i, "http"));
      origins.push(`${url.protocol}//${url.host}`);
      if (url.protocol === "http:") origins.push(`ws://${url.host}`);
      if (url.protocol === "https:") origins.push(`wss://${url.host}`);
    } catch {
      /* ignore malformed LIVEKIT_URL */
    }
  }
  const gateway = process.env.GATEWAY_PUBLIC_URL?.trim();
  if (gateway) {
    try {
      const url = new URL(gateway.replace(/^ws/i, "http"));
      origins.push(`${url.protocol}//${url.host}`);
      if (url.protocol === "http:") origins.push(`ws://${url.host}`);
      if (url.protocol === "https:") origins.push(`wss://${url.host}`);
    } catch {
      /* ignore */
    }
  }
  return [...new Set(origins)];
}

export function createCspNonce(): string {
  return btoa(crypto.randomUUID()).replace(/=/g, "");
}

export function buildContentSecurityPolicy(nonce: string, isDev: boolean): string {
  const connectSrc = parseConnectOrigins();
  const directives = [
    "default-src 'self'",
    isDev
      ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
      : `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src ${connectSrc.join(" ")}`,
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "trusted-types guildchat-default",
  ];
  if (!isDev) {
    directives.push("upgrade-insecure-requests");
  }
  return directives.join("; ");
}
