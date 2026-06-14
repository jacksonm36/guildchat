import { prisma } from "@repo/db";
import { Permission } from "@repo/permissions";
import { E2E_MESSAGE_VERSION } from "@repo/shared";
import type { CreateMessageInput } from "@repo/shared";
import { BadRequestError, NotFoundError } from "./app-error";
import {
  unwrapE2eStoredField,
  wrapE2eStoredField,
} from "./e2e-vault";
import {
  decryptFieldOptional,
  encryptFieldOptional,
} from "./field-encryption";
import { publishGatewayEventSafe, serializeForGateway } from "./gateway-service";
import { requireGuildPermission } from "./permission-service";

const messageSelect = {
  id: true,
  channelId: true,
  content: true,
  ciphertext: true,
  encryptionVersion: true,
  createdAt: true,
  editedAt: true,
  author: {
    select: {
      id: true,
      username: true,
    },
  },
} as const;

type MessageRow = {
  id: string;
  channelId: string;
  content: string | null;
  ciphertext: string | null;
  encryptionVersion: string | null;
  createdAt: Date;
  editedAt: Date | null;
  author: { id: string; username: string };
};

function messageVaultContext(channelId: string) {
  return `msg:${channelId}`;
}

function decryptMessageForClient<T extends MessageRow>(message: T): T {
  return {
    ...message,
    content: decryptFieldOptional(message.content),
    ciphertext: message.ciphertext
      ? unwrapE2eStoredField(message.ciphertext, messageVaultContext(message.channelId))
      : null,
  };
}

export async function listMessages(
  userId: string,
  guildId: string,
  channelId: string,
  limit = 50,
) {
  await requireGuildPermission(
    userId,
    guildId,
    Permission.VIEW_CHANNEL,
    channelId,
  );

  const channel = await prisma.channel.findFirst({
    where: { id: channelId, guildId, type: "text" },
  });
  if (!channel) throw new NotFoundError("Text channel not found");

  const messages = await prisma.message.findMany({
    where: { channelId },
    orderBy: { createdAt: "asc" },
    take: Math.min(limit, 100),
    select: messageSelect,
  });

  return messages.map(decryptMessageForClient);
}

export async function createMessage(
  userId: string,
  guildId: string,
  channelId: string,
  input: CreateMessageInput,
) {
  await requireGuildPermission(
    userId,
    guildId,
    Permission.SEND_MESSAGES,
    channelId,
  );

  const channel = await prisma.channel.findFirst({
    where: { id: channelId, guildId, type: "text" },
    select: { id: true, e2eEnabled: true },
  });
  if (!channel) throw new NotFoundError("Text channel not found");

  const hasCiphertext = Boolean(input.ciphertext?.trim());
  const hasContent = Boolean(input.content?.trim());

  if (channel.e2eEnabled) {
    if (!hasCiphertext || hasContent) {
      throw new BadRequestError("Encrypted channels require ciphertext-only messages");
    }
  } else if (!hasContent || hasCiphertext) {
    throw new BadRequestError("Unencrypted channels require plaintext content");
  }

  const storedContent = channel.e2eEnabled
    ? null
    : encryptFieldOptional(input.content!.trim());
  const storedCiphertext = channel.e2eEnabled
    ? wrapE2eStoredField(input.ciphertext!.trim(), messageVaultContext(channelId))
    : null;

  const message = await prisma.message.create({
    data: {
      channelId,
      authorId: userId,
      content: storedContent,
      ciphertext: storedCiphertext,
      encryptionVersion: channel.e2eEnabled
        ? (input.encryptionVersion ?? E2E_MESSAGE_VERSION)
        : null,
    },
    select: messageSelect,
  });

  const clientMessage = decryptMessageForClient(message);

  publishGatewayEventSafe(guildId, {
    t: "MESSAGE_CREATE",
    d: {
      guildId,
      message: serializeForGateway(clientMessage),
    },
  });

  return clientMessage;
}

export async function deleteMessage(
  userId: string,
  guildId: string,
  channelId: string,
  messageId: string,
) {
  const message = await prisma.message.findFirst({
    where: { id: messageId, channelId },
  });
  if (!message) throw new NotFoundError("Message not found");

  if (message.authorId === userId) {
    await requireGuildPermission(
      userId,
      guildId,
      Permission.VIEW_CHANNEL,
      channelId,
    );
  } else {
    await requireGuildPermission(
      userId,
      guildId,
      Permission.MANAGE_MESSAGES,
      channelId,
    );
  }

  await prisma.message.delete({ where: { id: messageId } });
}

export async function getChannelContext(
  userId: string,
  guildId: string,
  channelId: string,
) {
  const channel = await prisma.channel.findFirst({
    where: { id: channelId, guildId },
    select: {
      id: true,
      guildId: true,
      name: true,
      type: true,
      topic: true,
      e2eEnabled: true,
    },
  });
  if (!channel) throw new NotFoundError("Channel not found");

  await requireGuildPermission(
    userId,
    guildId,
    Permission.VIEW_CHANNEL,
    channelId,
  );

  if (channel.type !== "text") {
    return { channel, messages: [] };
  }

  const messages = await listMessages(userId, guildId, channelId);
  return { channel, messages };
}
