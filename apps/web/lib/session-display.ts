export function formatSessionDuration(durationMs: number) {
  const totalMinutes = Math.max(0, Math.floor(durationMs / 60_000));
  if (totalMinutes < 1) return "< 1 min";

  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

export function formatSessionCountry(country: string | null) {
  if (!country) return "Unknown location";
  if (country === "LAN") return "Local network";
  return country;
}

export function formatSessionBrowser(
  browserName: string | null,
  osName: string | null,
  userAgent: string | null,
) {
  if (browserName && osName) return `${browserName} on ${osName}`;
  if (browserName) return browserName;
  if (osName) return osName;
  if (!userAgent) return "Unknown browser";
  if (userAgent.length <= 72) return userAgent;
  return `${userAgent.slice(0, 69)}…`;
}
