type ApiErrorBody = {
  error?: string;
  details?: {
    fieldErrors?: Record<string, string[]>;
    formErrors?: string[];
  };
};

export function formatApiError(data: ApiErrorBody, status?: number): string {
  const fieldErrors = data.details?.fieldErrors;
  if (fieldErrors) {
    const parts = Object.entries(fieldErrors).flatMap(([field, messages]) =>
      (messages ?? []).map((message) => `${field}: ${message}`),
    );
    if (parts.length > 0) return parts.join(" · ");
  }

  if (data.details?.formErrors?.length) {
    return data.details.formErrors.join(" · ");
  }

  if (status === 403) {
    return `${data.error ?? "Forbidden"} — sign out and log in again as a platform admin.`;
  }

  if (status === 401) {
    return `${data.error ?? "Unauthorized"} — your session expired or was revoked. Sign in again.`;
  }

  return data.error ?? "Request failed";
}
