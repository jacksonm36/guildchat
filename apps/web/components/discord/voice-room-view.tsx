"use client";

import { createPortal } from "react-dom";
import { useEffect, useState } from "react";
import {
  RoomAudioRenderer,
  useLocalParticipant,
  useParticipants,
  useRoomContext,
} from "@livekit/components-react";
import { LocalAudioTrack } from "livekit-client";
import { VoiceInCallAdvancedSettings } from "./voice-noise-control";
import { useVoicePreferences } from "./voice-preferences-context";
import { useVoicePresence, type VoiceParticipantView } from "./voice-presence-context";
import { useVoiceSession } from "./voice-session-context";

/** Exposes the LiveKit mic track for preview meter + self-test while in voice. */
export function InCallMicBridge() {
  const { microphoneTrack, isMicrophoneEnabled } = useLocalParticipant();
  const { setInCallMicTrack } = useVoicePreferences();

  useEffect(() => {
    if (!isMicrophoneEnabled) {
      setInCallMicTrack(null);
      return;
    }

    const track = microphoneTrack?.track;
    const mediaTrack =
      track instanceof LocalAudioTrack
        ? track.mediaStreamTrack
        : (track?.mediaStreamTrack ?? null);

    setInCallMicTrack(mediaTrack);
    return () => setInCallMicTrack(null);
  }, [isMicrophoneEnabled, microphoneTrack, setInCallMicTrack]);

  return null;
}
function VoicePresenceBridge({
  channelId,
  channelName,
  guildId,
}: {
  channelId: string;
  channelName: string;
  guildId: string;
}) {
  const room = useRoomContext();
  const participants = useParticipants();
  const { localParticipant, isMicrophoneEnabled } = useLocalParticipant();
  const { updatePresence, setParticipants, registerControls } = useVoicePresence();
  const { beginDisconnect } = useVoiceSession();
  const [deafened, setDeafened] = useState(false);

  useEffect(() => {
    updatePresence({
      channelId,
      channelName,
      guildId,
      connected: true,
      connectedAt: Date.now(),
    });

    return () => {
      updatePresence({ connected: false });
    };
  }, [channelId, channelName, guildId, updatePresence]);

  useEffect(() => {
    updatePresence({ isMicEnabled: isMicrophoneEnabled, isDeafened: deafened });
  }, [deafened, isMicrophoneEnabled, updatePresence]);

  useEffect(() => {
    const views: VoiceParticipantView[] = participants.map((participant) => ({
      id: participant.identity,
      name: participant.name || participant.identity,
      isLocal: participant.identity === localParticipant.identity,
      isMuted: !participant.isMicrophoneEnabled,
      isSpeaking: participant.isSpeaking,
    }));

    if (!views.some((view) => view.isLocal) && localParticipant.identity) {
      views.unshift({
        id: localParticipant.identity,
        name: localParticipant.name || localParticipant.identity,
        isLocal: true,
        isMuted: !localParticipant.isMicrophoneEnabled,
        isSpeaking: localParticipant.isSpeaking,
      });
    }

    setParticipants(views);
  }, [participants, localParticipant, setParticipants]);

  useEffect(() => {
    registerControls({
      toggleMic: async () => {
        await localParticipant.setMicrophoneEnabled(!localParticipant.isMicrophoneEnabled);
      },
      toggleDeafen: async () => {
        setDeafened((prev) => {
          const next = !prev;
          void localParticipant.setMicrophoneEnabled(!next);
          return next;
        });
      },
      disconnect: async () => {
        beginDisconnect();
        await room.disconnect();
      },
    });

    return () => registerControls(null);
  }, [beginDisconnect, localParticipant, registerControls, room]);

  return null;
}

/** Renders in-call controls inside the gear menu (must stay under LiveKitRoom). */
function VoiceInCallSettingsPortal() {
  const [slot, setSlot] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const update = () => {
      setSlot(document.getElementById("voice-in-call-settings-slot"));
    };
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  if (!slot) return null;

  return createPortal(<VoiceInCallAdvancedSettings />, slot);
}

export function VoiceRoomView({
  channelId,
  channelName,
  guildId,
}: {
  channelId: string;
  channelName: string;
  guildId: string;
}) {
  const { presence } = useVoicePresence();

  return (
    <>
      <InCallMicBridge />
      <VoicePresenceBridge
        channelId={channelId}
        channelName={channelName}
        guildId={guildId}
      />
      <RoomAudioRenderer volume={presence.isDeafened ? 0 : 1} />
      <VoiceInCallSettingsPortal />
    </>
  );
}
