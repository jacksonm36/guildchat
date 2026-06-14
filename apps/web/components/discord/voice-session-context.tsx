"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { DisconnectReason } from "livekit-client";
import { useVoicePreferences } from "./voice-preferences-context";
import { useVoicePresence } from "./voice-presence-context";

export type ActiveVoiceSession = {
  token: string;
  url: string;
  roomName: string;
  canPublish: boolean;
  guildId: string;
  channelId: string;
  channelName: string;
};

type VoiceSessionContextValue = {
  session: ActiveVoiceSession | null;
  joinLoading: boolean;
  joinError: string | null;
  canPublish: boolean;
  declinedVoiceJoin: boolean;
  joinVoice: (args: {
    guildId: string;
    channelId: string;
    channelName: string;
  }) => Promise<void>;
  leaveVoice: () => void;
  beginDisconnect: () => void;
  clearDeclinedVoiceJoin: () => void;
  clearJoinError: () => void;
  prefetchVoiceToken: (guildId: string, channelId: string) => void;
  handleDisconnected: (reason?: DisconnectReason) => void;
  handleJoinError: (message: string) => void;
};

const VoiceSessionContext = createContext<VoiceSessionContextValue | null>(null);

export function VoiceSessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<ActiveVoiceSession | null>(null);
  const [joinLoading, setJoinLoading] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [canPublish, setCanPublish] = useState(true);
  const [declinedVoiceJoin, setDeclinedVoiceJoin] = useState(false);
  const pendingTokenRef = useRef<
    Map<string, Omit<ActiveVoiceSession, "guildId" | "channelId" | "channelName">>
  >(new Map());
  const leavingRef = useRef(false);
  const { clearPresence } = useVoicePresence();
  const { ensureMicPermission, preferences } = useVoicePreferences();

  const tokenKey = (guildId: string, channelId: string) => `${guildId}:${channelId}`;

  const clearDeclinedVoiceJoin = useCallback(() => {
    setDeclinedVoiceJoin(false);
  }, []);

  const beginDisconnect = useCallback(() => {
    leavingRef.current = true;
    setDeclinedVoiceJoin(true);
    setJoinError(null);
  }, []);

  const leaveVoice = useCallback(() => {
    leavingRef.current = true;
    setDeclinedVoiceJoin(true);
    setSession(null);
    setJoinError(null);
    clearPresence();
    leavingRef.current = false;
  }, [clearPresence]);

  const handleDisconnected = useCallback((reason?: DisconnectReason) => {
    // LiveKitRoom tears down the Room (client disconnect) when options/callback deps change.
    // Ignore that churn unless the user explicitly left voice.
    if (reason === DisconnectReason.CLIENT_INITIATED && !leavingRef.current) {
      return;
    }

    if (!leavingRef.current) {
      setJoinError("Disconnected from voice channel");
    }
    setSession(null);
    clearPresence();
    leavingRef.current = false;
  }, [clearPresence]);

  const handleJoinError = useCallback((message: string) => {
    if (message.includes("Client initiated disconnect")) return;
    setJoinError(message);
  }, []);

  const prefetchVoiceToken = useCallback((guildId: string, channelId: string) => {
    const key = tokenKey(guildId, channelId);
    if (pendingTokenRef.current.has(key)) return;

    void fetch(`/api/v1/guilds/${guildId}/channels/${channelId}/voice/token`, {
      method: "POST",
    })
      .then((response) => response.json().then((data) => ({ ok: response.ok, data })))
      .then(({ ok, data }) => {
        if (!ok) return;
        pendingTokenRef.current.set(key, {
          token: data.token,
          url: data.url,
          roomName: data.roomName,
          canPublish: Boolean(data.canPublish),
        });
        setCanPublish(Boolean(data.canPublish));
      })
      .catch(() => undefined);
  }, []);

  const joinVoice = useCallback(
    async ({
      guildId,
      channelId,
      channelName,
    }: {
      guildId: string;
      channelId: string;
      channelName: string;
    }) => {
      setJoinLoading(true);
      setJoinError(null);
      leavingRef.current = false;
      setDeclinedVoiceJoin(false);

      try {
        if (preferences.wantMic) {
          const micOk = await ensureMicPermission({ keepPreview: false });
          if (!micOk) {
            setJoinError(
              "Allow microphone access to join voice. Open the gear icon or click Allow when prompted.",
            );
            return;
          }
        }

        const key = tokenKey(guildId, channelId);
        let pending = pendingTokenRef.current.get(key);

        if (!pending) {
          const response = await fetch(
            `/api/v1/guilds/${guildId}/channels/${channelId}/voice/token`,
            { method: "POST" },
          );
          const data = await response.json();
          if (!response.ok) {
            setJoinError(data.error ?? "Could not join voice channel");
            return;
          }
          pending = {
            token: data.token,
            url: data.url,
            roomName: data.roomName,
            canPublish: Boolean(data.canPublish),
          };
          pendingTokenRef.current.set(key, pending);
        }

        setCanPublish(pending.canPublish);
        setSession({
          ...pending,
          guildId,
          channelId,
          channelName,
        });
      } catch {
        setJoinError("Could not connect to voice server");
      } finally {
        setJoinLoading(false);
      }
    },
    [ensureMicPermission, preferences.wantMic],
  );

  const value = useMemo(
    () => ({
      session,
      joinLoading,
      joinError,
      canPublish,
      declinedVoiceJoin,
      joinVoice,
      leaveVoice,
      beginDisconnect,
      clearDeclinedVoiceJoin,
      clearJoinError: () => setJoinError(null),
      prefetchVoiceToken,
      handleDisconnected,
      handleJoinError,
    }),
    [
      session,
      joinLoading,
      joinError,
      canPublish,
      declinedVoiceJoin,
      joinVoice,
      leaveVoice,
      beginDisconnect,
      clearDeclinedVoiceJoin,
      prefetchVoiceToken,
      handleDisconnected,
      handleJoinError,
    ],
  );

  return (
    <VoiceSessionContext.Provider value={value}>{children}</VoiceSessionContext.Provider>
  );
}

export function useVoiceSession() {
  const context = useContext(VoiceSessionContext);
  if (!context) {
    throw new Error("useVoiceSession must be used within VoiceSessionProvider");
  }
  return context;
}
