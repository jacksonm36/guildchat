"use client";

import { useEffect } from "react";
import { requestE2eKeyProvision } from "@/lib/e2e-provision";
import { useGatewaySubscription } from "./gateway-context";
import { useE2E } from "./e2e-context";

/** Auto-share channel encryption keys when members join or request them. */
export function E2EAutoShare() {
  const { ready, identity, distributeKeysToMember } = useE2E();

  useEffect(() => {
    if (!ready || !identity) return;
    void requestE2eKeyProvision();
  }, [ready, identity]);

  useGatewaySubscription({
    onMemberAdd: (member, guildId) => {
      void distributeKeysToMember(guildId, member.userId);
    },
    onE2eKeysRequested: (userId, guildId) => {
      void distributeKeysToMember(guildId, userId);
    },
  });

  return null;
}
