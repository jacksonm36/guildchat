interface TrustedTypePolicy {
  createHTML(input: string): unknown;
  createScriptURL(input: string): unknown;
}

interface TrustedTypePolicyFactory {
  createPolicy(
    name: string,
    rules: {
      createHTML?: (input: string) => string;
      createScriptURL?: (input: string) => string;
    },
  ): TrustedTypePolicy;
  getExposedPolicy?(name: string): TrustedTypePolicy | null;
}

interface Window {
  trustedTypes?: TrustedTypePolicyFactory;
}
