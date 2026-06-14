import { z } from "zod";
import { emailSchema } from "./email";
import { isSafeDisplayText, sanitizePlainText } from "./safe-text";

export { isSafeDisplayText, sanitizePlainText } from "./safe-text";
export { emailSchema } from "./email";

const displayNameField = z
  .string()
  .min(1)
  .max(32)
  .refine(isSafeDisplayText, { message: "Contains invalid characters" })
  .transform(sanitizePlainText);

const guildNameField = z
  .string()
  .min(2)
  .max(100)
  .refine(isSafeDisplayText, { message: "Contains invalid characters" })
  .transform(sanitizePlainText);

const channelTopicField = z
  .string()
  .max(1024)
  .refine((value) => isSafeDisplayText(value) || value.trim().length === 0, {
    message: "Contains invalid characters",
  })
  .transform(sanitizePlainText);

export const registerSchema = z.object({
  username: z
    .string()
    .min(3)
    .max(32)
    .regex(/^[a-zA-Z0-9_]+$/),
  email: emailSchema,
  password: z.string().min(12).max(128),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;

export const createGuildSchema = z.object({
  name: guildNameField,
});

export const updateGuildSchema = z.object({
  name: guildNameField.optional(),
});

export const createChannelSchema = z.object({
  name: z
    .string()
    .min(1)
    .max(100)
    .regex(/^[a-z0-9-_]+$/),
  type: z.enum(["text", "voice", "category"]).default("text"),
  topic: channelTopicField.optional(),
  parentId: z.string().uuid().optional(),
  position: z.number().int().min(0).optional(),
});

export const updateChannelSchema = z.object({
  name: z
    .string()
    .min(1)
    .max(100)
    .regex(/^[a-z0-9-_]+$/)
    .optional(),
  topic: channelTopicField.nullable().optional(),
  position: z.number().int().min(0).optional(),
  parentId: z.string().uuid().nullable().optional(),
});

export const createRoleSchema = z.object({
  name: guildNameField,
  color: z.number().int().min(0).max(0xffffff).default(0),
  permissions: z.string().regex(/^\d+$/).default("0"),
  position: z.number().int().min(0).optional(),
});

export const updateRoleSchema = z.object({
  name: guildNameField.optional(),
  color: z.number().int().min(0).max(0xffffff).optional(),
  permissions: z.string().regex(/^\d+$/).optional(),
  position: z.number().int().min(0).optional(),
});

export const addMemberSchema = z
  .object({
    userId: z.string().uuid().optional(),
    email: emailSchema.optional(),
    roleIds: z.array(z.string().uuid()).optional(),
    nickname: displayNameField.optional(),
  })
  .refine((data) => data.userId || data.email, {
    message: "Provide userId or email",
  });

export const updateMemberSchema = z.object({
  nickname: displayNameField.nullable().optional(),
  roleIds: z.array(z.string().uuid()).optional(),
});

export const createMessageSchema = z
  .object({
    content: z
      .string()
      .min(1)
      .max(4000)
      .transform(sanitizePlainText)
      .refine((value) => value.trim().length > 0, { message: "Message is empty" })
      .optional(),
    ciphertext: z.string().min(1).max(16_384).optional(),
    encryptionVersion: z.string().max(16).optional(),
  })
  .refine((data) => Boolean(data.content) !== Boolean(data.ciphertext), {
    message: "Provide either content or ciphertext, not both",
  });

export const adminCreateUserSchema = z.object({
  username: z
    .string()
    .min(3)
    .max(32)
    .regex(/^[a-zA-Z0-9_]+$/),
  email: emailSchema,
  password: z.string().min(8).max(128),
  isAdmin: z.boolean().optional(),
});

export const adminUpdateUserSchema = z.object({
  username: z
    .string()
    .min(3)
    .max(32)
    .regex(/^[a-zA-Z0-9_]+$/)
    .optional(),
  email: emailSchema.optional(),
  password: z.string().min(8).max(128).optional(),
  isAdmin: z.boolean().optional(),
});

export const channelOverwriteSchema = z.object({
  targetId: z.string().uuid(),
  targetType: z.enum(["role", "member"]),
  allow: z.string().regex(/^\d+$/).default("0"),
  deny: z.string().regex(/^\d+$/).default("0"),
});

export type CreateGuildInput = z.infer<typeof createGuildSchema>;
export type CreateChannelInput = z.infer<typeof createChannelSchema>;
export type UpdateChannelInput = z.infer<typeof updateChannelSchema>;
export type CreateRoleInput = z.infer<typeof createRoleSchema>;
export type UpdateRoleInput = z.infer<typeof updateRoleSchema>;
export type AddMemberInput = z.infer<typeof addMemberSchema>;
export type UpdateMemberInput = z.infer<typeof updateMemberSchema>;
export type CreateMessageInput = z.infer<typeof createMessageSchema>;
export type AdminCreateUserInput = z.infer<typeof adminCreateUserSchema>;
export type AdminUpdateUserInput = z.infer<typeof adminUpdateUserSchema>;

export { checkRateLimit, type RateLimitResult } from "./rate-limit";
export { assertProductionSecrets, isProductionMode } from "./env-security";

export const E2E_MESSAGE_VERSION = "v1";

export { gatewayOpcodes } from "./gateway-opcodes";
export {
  signGatewayToken,
  verifyGatewayToken,
  type GatewayTokenPayload,
} from "./gateway-auth";
export type {
  GatewayDispatchPayload,
  GatewayInboundFrame,
  GatewayMemberPayload,
  GatewayMessagePayload,
  GatewayOutboundFrame,
  GatewayPublishBody,
  GatewayInvalidateBody,
  GatewayRolePayload,
} from "./gateway-events";
