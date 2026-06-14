export const Permission = {
  VIEW_CHANNEL: 1n << 0n,
  SEND_MESSAGES: 1n << 1n,
  MANAGE_MESSAGES: 1n << 2n,
  MANAGE_CHANNELS: 1n << 3n,
  MANAGE_GUILD: 1n << 4n,
  ADMINISTRATOR: 1n << 5n,
  CONNECT: 1n << 6n,
  SPEAK: 1n << 7n,
  MANAGE_ROLES: 1n << 8n,
  KICK_MEMBERS: 1n << 9n,
  BAN_MEMBERS: 1n << 10n,
  MANAGE_NICKNAMES: 1n << 11n,
  CREATE_INVITE: 1n << 12n,
} as const;

export const ALL_PERMISSIONS = Object.values(Permission).reduce(
  (acc, value) => acc | value,
  0n,
);

export const DEFAULT_EVERYONE_PERMISSIONS =
  Permission.VIEW_CHANNEL |
  Permission.SEND_MESSAGES |
  Permission.CONNECT |
  Permission.SPEAK |
  Permission.CREATE_INVITE;

export const PERMISSION_LABELS: Record<string, string> = {
  VIEW_CHANNEL: "View channels",
  SEND_MESSAGES: "Send messages",
  MANAGE_MESSAGES: "Manage messages",
  MANAGE_CHANNELS: "Manage channels",
  MANAGE_GUILD: "Manage server",
  ADMINISTRATOR: "Administrator",
  CONNECT: "Connect (voice)",
  SPEAK: "Speak (voice)",
  MANAGE_ROLES: "Manage roles",
  KICK_MEMBERS: "Kick members",
  BAN_MEMBERS: "Ban members",
  MANAGE_NICKNAMES: "Manage nicknames",
  CREATE_INVITE: "Create invite",
};

export function hasPermission(
  userPermissions: bigint,
  required: bigint,
): boolean {
  if ((userPermissions & Permission.ADMINISTRATOR) !== 0n) return true;
  return (userPermissions & required) === required;
}

export function combinePermissions(...values: bigint[]): bigint {
  return values.reduce((acc, value) => acc | value, 0n);
}

export function permissionsFromString(value: string): bigint {
  return BigInt(value);
}

export function permissionsToString(value: bigint): string {
  return value.toString();
}

export function listPermissionFlags(value: bigint): string[] {
  return Object.entries(Permission)
    .filter(([, bit]) => (value & bit) !== 0n)
    .map(([name]) => name);
}
