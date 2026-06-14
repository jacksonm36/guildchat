"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { LiveKitRoom, useRoomContext } from "@livekit/components-react";
import "@livekit/components-styles";
import {
  ExternalE2EEKeyProvider,
  RoomEvent,
  type E2EEOptions,
  type MediaDeviceFailure,
  type RoomOptions,
} from "livekit-client";
import { VoiceRoomView } from "./voice-room-view";
import { useE2E } from "./e2e-context";
import { useVoicePreferences } from "./voice-preferences-context";
import { useVoiceSession } from "./voice-session-context";
import { buildLiveKitCaptureDefaults, type VoicePreferences } from "@/lib/voice-preferences";
import { voiceRoomOptions } from "@/lib/voice-audio";
import { getLiveKitE2EEWorker } from "@/lib/livekit-e2ee";

function VoiceDeviceBinder() {
  const room = useRoomContext();
  const { preferences, updateActiveDevices, clearActiveDevices, refreshDevices } =
    useVoicePreferences();

  const syncActiveDevices = useCallback(() => {
    const inputDeviceId = room.getActiveDevice("audioinput") ?? null;
    const outputDeviceId = room.getActiveDevice("audiooutput") ?? null;
    updateActiveDevices({
      inputDeviceId,
      outputDeviceId,
      inCall: true,
    });
    void refreshDevices();
  }, [room, refreshDevices, updateActiveDevices]);

  useEffect(() => {
    syncActiveDevices();

    room.on(RoomEvent.Connected, syncActiveDevices);
    room.on(RoomEvent.ActiveDeviceChanged, syncActiveDevices);

    return () => {
      room.off(RoomEvent.Connected, syncActiveDevices);
      room.off(RoomEvent.ActiveDeviceChanged, syncActiveDevices);
      clearActiveDevices();
    };
  }, [room, syncActiveDevices, clearActiveDevices]);

  useEffect(() => {
    if (preferences.inputDeviceId) {
      void room.switchActiveDevice("audioinput", preferences.inputDeviceId);
    }
  }, [room, preferences.inputDeviceId]);

  useEffect(() => {
    if (preferences.outputDeviceId) {
      void room.switchActiveDevice("audiooutput", preferences.outputDeviceId);
    }
  }, [room, preferences.outputDeviceId]);

  return null;
}

function VoiceE2EEEnabler() {
  const room = useRoomContext();

  useEffect(() => {
    void room.setE2EEEnabled(true);
  }, [room]);

  return null;
}

function buildSessionRoomOptions(
  preferences: VoicePreferences,
  encryption?: E2EEOptions,
): RoomOptions {
  return {
    ...voiceRoomOptions,
    audioCaptureDefaults: {
      ...voiceRoomOptions.audioCaptureDefaults,
      ...buildLiveKitCaptureDefaults(preferences),
    },
    ...(preferences.outputDeviceId.trim()
      ? { audioOutput: { deviceId: preferences.outputDeviceId.trim() } }
      : {}),
    ...(encryption ? { encryption } : {}),
  };
}

export function VoiceSessionHost() {
  const { session, handleDisconnected, handleJoinError, clearJoinError, leaveVoice } =
    useVoiceSession();
  const { preferences } = useVoicePreferences();
  const { ensureChannelKeys, getVoicePassphrase } = useE2E();
  const [voiceEncryption, setVoiceEncryption] = useState<E2EEOptions | undefined>();
  const [voiceE2EReady, setVoiceE2EReady] = useState(false);

  useEffect(() => {
    if (!session) {
      setVoiceEncryption(undefined);
      setVoiceE2EReady(false);
      return;
    }

    let cancelled = false;
    setVoiceE2EReady(false);

    void (async () => {
      const keysReady = await ensureChannelKeys(session.guildId, session.channelId);
      const passphrase = keysReady
        ? await getVoicePassphrase(session.guildId, session.channelId)
        : null;
      if (cancelled) return;

      if (!passphrase) {
        handleJoinError(
          "Voice requires end-to-end encryption keys. Open this channel in chat first, or wait for a member to share keys.",
        );
        leaveVoice();
        return;
      }

      const keyProvider = new ExternalE2EEKeyProvider();
      await keyProvider.setKey(passphrase);
      setVoiceEncryption({ keyProvider, worker: getLiveKitE2EEWorker() });
      setVoiceE2EReady(true);
    })();

    return () => {
      cancelled = true;
    };
  }, [
    session?.roomName,
    ensureChannelKeys,
    getVoicePassphrase,
    session,
    handleJoinError,
    leaveVoice,
  ]);

  const roomOptions = useMemo(
    () => buildSessionRoomOptions(preferences, voiceEncryption),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- snapshot prefs at session start only
    [session?.roomName, voiceEncryption],
  );

  const publishAudio =
    session?.canPublish && preferences.wantMic && !preferences.joinMuted;

  const onRoomError = useCallback(
    (err: Error) => {
      handleJoinError(err.message ?? String(err));
    },
    [handleJoinError],
  );

  const onMediaDeviceFailure = useCallback(
    (reason?: MediaDeviceFailure) => {
      handleJoinError(
        reason
          ? `Media device error: ${reason}. Check mic permissions in the gear menu.`
          : "Could not access mic or camera.",
      );
    },
    [handleJoinError],
  );

  if (!session || !voiceE2EReady) return null;

  return (
    <div className="pointer-events-none fixed h-0 w-0 overflow-hidden opacity-0" aria-hidden>
      <LiveKitRoom
        key={session.roomName}
        token={session.token}
        serverUrl={session.url}
        connect
        options={roomOptions}
        audio={publishAudio}
        video={preferences.wantCamera}
        data-lk-theme="default"
        className="lk-room-container !bg-transparent"
        onConnected={clearJoinError}
        onDisconnected={handleDisconnected}
        onError={onRoomError}
        onMediaDeviceFailure={onMediaDeviceFailure}
      >
        {voiceEncryption ? <VoiceE2EEEnabler /> : null}
        <VoiceDeviceBinder />
        <VoiceRoomView
          channelId={session.channelId}
          channelName={session.channelName}
          guildId={session.guildId}
        />
      </LiveKitRoom>
    </div>
  );
}
