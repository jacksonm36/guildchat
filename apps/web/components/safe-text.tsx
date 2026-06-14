import { sanitizePlainText } from "@repo/shared";

/** Render user-controlled strings as plain text (React-escaped + normalized). */
export function SafeText({
  value,
  as: Tag = "span",
  className,
}: {
  value: string | null | undefined;
  as?: "span" | "p";
  className?: string;
}) {
  if (value == null || value === "") return null;
  return <Tag className={className}>{sanitizePlainText(value)}</Tag>;
}
