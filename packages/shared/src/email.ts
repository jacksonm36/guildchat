import { z } from "zod";

/** Normal emails plus self-hosted/local forms (e.g. admin@admin.local, test@local). */
export const emailSchema = z
  .string()
  .trim()
  .min(3)
  .max(255)
  .refine(
    (value) => /^[^\s@]+@[^\s@]+$/.test(value) || z.string().email().safeParse(value).success,
    { message: "Invalid email address" },
  )
  .transform((value) => value.toLowerCase());
