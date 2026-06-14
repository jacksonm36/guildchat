/** Restrict Worker/script URL creation to same-origin paths (LiveKit E2EE worker). */
export function installTrustedTypesPolicy() {
  if (typeof window === "undefined") return;

  const factory = window.trustedTypes;
  if (!factory?.createPolicy) return;

  try {
    factory.createPolicy("guildchat-default", {
      createHTML: (input) => input,
      createScriptURL: (input) => {
        if (input.startsWith("/")) return input;
        const url = new URL(input, window.location.origin);
        if (url.origin === window.location.origin) return url.pathname + url.search;
        throw new TypeError("Blocked untrusted script URL");
      },
    });
  } catch {
    /* policy already registered (HMR) */
  }
}
