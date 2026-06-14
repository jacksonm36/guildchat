"use client";

import type { ReactNode } from "react";
import { E2EAutoShare } from "./e2e-auto-share";
import { E2EProvider } from "./e2e-context";
import { E2eIdentitySetupPrompt } from "./e2e-identity-setup-prompt";
import { GatewayProvider } from "./gateway-context";
import { VoicePreferencesProvider } from "./voice-preferences-context";
import { VoicePresenceProvider } from "./voice-presence-context";
import { VoiceSessionProvider } from "./voice-session-context";
import { VoiceSessionHost } from "./voice-session-host";

export function GuildVoiceProviders({ children }: { children: ReactNode }) {
  return (
    <E2EProvider>
      <E2eIdentitySetupPrompt />
      <GatewayProvider>
        <E2EAutoShare />
        <VoicePreferencesProvider>
          <VoicePresenceProvider>
            <VoiceSessionProvider>
              {children}
              <VoiceSessionHost />
            </VoiceSessionProvider>
          </VoicePresenceProvider>
        </VoicePreferencesProvider>
      </GatewayProvider>
    </E2EProvider>
  );
}
