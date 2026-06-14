import { provisionMyE2eKeys } from "@repo/server";
import { handleApiError, json, requireApiUser } from "@/lib/api";

export async function POST() {
  try {
    const { userId } = await requireApiUser();
    const result = await provisionMyE2eKeys(userId);
    return json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
