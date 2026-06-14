export type ClientRequestMeta = {
  ip: string | null;
  userAgent: string | null;
  browserName: string | null;
  osName: string | null;
  country: string | null;
};

function headerValue(
  headers: Headers | { get(name: string): string | null },
  name: string,
): string | null {
  const value = headers.get(name)?.trim();
  return value || null;
}

function firstForwardedIp(forwarded: string): string | null {
  const first = forwarded.split(",")[0]?.trim();
  return first || null;
}

function normalizeIp(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("::ffff:")) return trimmed.slice(7);
  return trimmed.slice(0, 45);
}

function isPrivateOrLocalIp(ip: string): boolean {
  if (ip === "::1" || ip === "127.0.0.1" || ip === "localhost") return true;
  if (ip.startsWith("10.")) return true;
  if (ip.startsWith("192.168.")) return true;
  if (ip.startsWith("169.254.")) return true;
  if (ip.startsWith("fc") || ip.startsWith("fd")) return true;
  if (ip.startsWith("fe80:")) return true;

  const match = /^172\.(\d+)\./.exec(ip);
  if (match) {
    const second = Number(match[1]);
    if (second >= 16 && second <= 31) return true;
  }

  return false;
}

export function extractClientIp(
  headers: Headers | { get(name: string): string | null },
): string | null {
  const forwarded = headerValue(headers, "x-forwarded-for");
  if (forwarded) {
    const ip = normalizeIp(firstForwardedIp(forwarded));
    if (ip) return ip;
  }

  for (const name of ["cf-connecting-ip", "x-real-ip", "x-client-ip"]) {
    const ip = normalizeIp(headerValue(headers, name));
    if (ip) return ip;
  }

  return null;
}

function parseBrowserName(userAgent: string): string | null {
  if (/Edg\//.test(userAgent)) return "Edge";
  if (/OPR\//.test(userAgent) || /Opera/.test(userAgent)) return "Opera";
  if (/Firefox\//.test(userAgent)) return "Firefox";
  if (/Chrome\//.test(userAgent) && !/Edg\//.test(userAgent)) return "Chrome";
  if (/Safari\//.test(userAgent) && !/Chrome\//.test(userAgent)) return "Safari";
  return null;
}

function parseOsName(userAgent: string): string | null {
  if (/Windows NT/.test(userAgent)) return "Windows";
  if (/Mac OS X/.test(userAgent)) return "macOS";
  if (/Android/.test(userAgent)) return "Android";
  if (/iPhone|iPad|iPod/.test(userAgent)) return "iOS";
  if (/Linux/.test(userAgent)) return "Linux";
  return null;
}

export function resolveCountryCode(
  headers: Headers | { get(name: string): string | null },
  ip: string | null,
): string | null {
  for (const name of ["cf-ipcountry", "x-vercel-ip-country", "x-geo-country"]) {
    const code = headerValue(headers, name)?.toUpperCase();
    if (code && code !== "XX" && code.length <= 3) return code;
  }

  if (!ip) return null;
  if (isPrivateOrLocalIp(ip)) return "LAN";
  return null;
}

export function clientMetaFromHeaders(
  headers: Headers | { get(name: string): string | null },
): ClientRequestMeta {
  const userAgent = headerValue(headers, "user-agent");
  const ip = extractClientIp(headers);

  return {
    ip,
    userAgent: userAgent?.slice(0, 512) ?? null,
    browserName: userAgent ? parseBrowserName(userAgent) : null,
    osName: userAgent ? parseOsName(userAgent) : null,
    country: resolveCountryCode(headers, ip),
  };
}
