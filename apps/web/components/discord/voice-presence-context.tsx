"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type VoiceParticipantView = {
  id: string;
  name: string;
  isLocal: boolean;
  isMuted: boolean;
  isSpeaking: boolean;
};

export type VoicePresenceSnapshot = {
  channelId: string | null;
  channelName: string | null;
  guildId: string | null;
  connected: boolean;
  connectedAt: number | null;
  participants: VoiceParticipantView[];
  isMicEnabled: boolean;
  isDeafened: boolean;
};

type VoiceControlHandlers = {
  toggleMic: () => Promise<void>;
  toggleDeafen: () => Promise<void>;
  disconnect: () => Promise<void>;
};

type VoicePresenceContextValue = {
  presence: VoicePresenceSnapshot;
  controls: VoiceControlHandlers | null;
  updatePresence: (patch: Partial<VoicePresenceSnapshot>) => void;
  setParticipants: (participants: VoiceParticipantView[]) => void;
  registerControls: (handlers: VoiceControlHandlers | null) => void;
  clearPresence: () => void;
};

const emptyPresence: VoicePresenceSnapshot = {
  channelId: null,
  channelName: null,
  guildId: null,
  connected: false,
  connectedAt: null,
  participants: [],
  isMicEnabled: true,
  isDeafened: false,
};

const VoicePresenceContext = createContext<VoicePresenceContextValue | null>(null);

export function VoicePresenceProvider({ children }: { children: ReactNode }) {
  const [presence, setPresence] = useState<VoicePresenceSnapshot>(emptyPresence);
  const [controls, setControls] = useState<VoiceControlHandlers | null>(null);

  const updatePresence = useCallback((patch: Partial<VoicePresenceSnapshot>) => {
    setPresence((prev) => ({ ...prev, ...patch }));
  }, []);

  const setParticipants = useCallback((participants: VoiceParticipantView[]) => {
    setPresence((prev) => ({ ...prev, participants }));
  }, []);

  const registerControls = useCallback((handlers: VoiceControlHandlers | null) => {
    setControls(handlers);
  }, []);

  const clearPresence = useCallback(() => {
    setPresence(emptyPresence);
    setControls(null);
  }, []);

  const value = useMemo(
    () => ({
      presence,
      controls,
      updatePresence,
      setParticipants,
      registerControls,
      clearPresence,
    }),
    [presence, controls, updatePresence, setParticipants, registerControls, clearPresence],
  );

  return (
    <VoicePresenceContext.Provider value={value}>{children}</VoicePresenceContext.Provider>
  );
}

export function useVoicePresence() {
  const context = useContext(VoicePresenceContext);
  if (!context) {
    throw new Error("useVoicePresence must be used within VoicePresenceProvider");
  }
  return context;
}

export function useVoiceChannelParticipants(channelId: string) {
  const { presence } = useVoicePresence();
  if (presence.channelId !== channelId) return [];
  return presence.participants;
}
