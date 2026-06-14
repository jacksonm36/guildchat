import { gatewayOpcodes } from "./gateway-opcodes";

export type GatewayMessagePayload = {
  id: string;
  channelId: string;
  content: string | null;
  ciphertext?: string | null;
  encryptionVersion?: string | null;
  createdAt: string;
  editedAt?: string | null;
  author: { id: string; username: string };
};

export type GatewayRolePayload = {
  id: string;
  name: string;
  color: number;
  permissions: string;
  position: number;
  isDefault: boolean;
};

export type GatewayMemberPayload = {
  id: string;
  userId: string;
  nickname: string | null;
  user: { id: string; username: string; email: string; isAdmin: boolean };
  roles: { role: GatewayRolePayload }[];
};

export type GatewayDispatchPayload =
  | { t: "READY"; d: { userId: string; guildIds: string[] } }
  | { t: "MESSAGE_CREATE"; d: { guildId: string; message: GatewayMessagePayload } }
  | { t: "GUILD_MEMBER_ADD"; d: { guildId: string; member: GatewayMemberPayload } }
  | { t: "GUILD_MEMBER_UPDATE"; d: { guildId: string; member: GatewayMemberPayload } }
  | { t: "GUILD_MEMBER_REMOVE"; d: { guildId: string; userId: string } }
  | { t: "E2E_KEYS_REQUESTED"; d: { guildId: string; userId: string } };

export type GatewayOutboundFrame =
  | ({ op: typeof gatewayOpcodes.DISPATCH } & GatewayDispatchPayload)
  | { op: typeof gatewayOpcodes.HEARTBEAT; d: null };

export type GatewayInboundFrame =
  | { op: typeof gatewayOpcodes.IDENTIFY; d: { token: string } }
  | { op: typeof gatewayOpcodes.HEARTBEAT; d?: null };

export type GatewayPublishBody = {
  guildId: string;
  event: GatewayDispatchPayload;
};

export type GatewayInvalidateBody = {
  userId: string;
};
