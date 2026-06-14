export type GuildSummary = {
  id: string;
  name: string;
  iconKey: string | null;
  ownerId: string;
  channels: ChannelSummary[];
  roles: RoleSummary[];
};

export type ChannelSummary = {
  id: string;
  name: string;
  type: string;
  topic: string | null;
  position: string;
  parentId: string | null;
};

export type RoleSummary = {
  id: string;
  name: string;
  color: number;
  permissions: string;
  position: number;
  isDefault: boolean;
};

export type MessageSummary = {
  id: string;
  channelId: string;
  content: string | null;
  ciphertext?: string | null;
  encryptionVersion?: string | null;
  createdAt: string;
  author: { id: string; username: string };
};

export type MemberSummary = {
  id: string;
  userId: string;
  nickname: string | null;
  user: { id: string; username: string; email: string; isAdmin: boolean };
  roles: { role: RoleSummary }[];
};

export type UserSummary = {
  id: string;
  username: string;
  email: string;
  isAdmin: boolean;
  createdAt: string;
};

export function guildInitial(name: string) {
  return name.trim().charAt(0).toUpperCase() || "G";
}

export function roleColorHex(color: number) {
  return `#${color.toString(16).padStart(6, "0")}`;
}
