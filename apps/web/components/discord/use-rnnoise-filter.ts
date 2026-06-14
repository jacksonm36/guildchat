"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LocalAudioTrack, ConnectionState } from "livekit-client";
import { useLocalParticipant, useRoomContext } from "@livekit/components-react";
import {
  createRnnoiseProcessor,
  isRnnoiseSupported,
  RNNOISE_PROCESSOR_NAME,
  type RnnoiseTrackProcessor,
} from "@/lib/rnnoise-processor";
import { IN_CALL_MONITOR_GAIN } from "@/lib/voice-audio";
import { useVoicePreferences } from "./voice-preferences-context";

export function useRnnoiseFilter() {
  const room = useRoomContext();
  const { microphoneTrack } = useLocalParticipant();
  const { preferences, updatePreferences } = useVoicePreferences();
  const processorRef = useRef<RnnoiseTrackProcessor | null>(null);
  const [supported] = useState(isRnnoiseSupported);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const enabled = supported ? preferences.rnnoiseEnabled : false;

  const applyFilter = useCallback(
    async (nextEnabled: boolean) => {
      const publication = microphoneTrack;
      const track = publication?.track;

      if (!track || !(track instanceof LocalAudioTrack)) {
        return;
      }

      setPending(true);
      setError(null);

      try {
        const current = track.getProcessor();

        if (nextEnabled) {
          if (!processorRef.current) {
            processorRef.current = createRnnoiseProcessor();
          }
          if (current?.name !== RNNOISE_PROCESSOR_NAME) {
            await track.setProcessor(processorRef.current);
          }
        } else if (current?.name === RNNOISE_PROCESSOR_NAME) {
          await track.stopProcessor();
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not toggle noise removal");
      } finally {
        setPending(false);
      }
    },
    [microphoneTrack],
  );

  const setEnabled = useCallback(
    (nextEnabled: boolean) => {
      updatePreferences({ rnnoiseEnabled: nextEnabled });
    },
    [updatePreferences],
  );

  useEffect(() => {
    if (!supported || room.state !== ConnectionState.Connected) return;
    void applyFilter(enabled).catch(() => undefined);
  }, [supported, enabled, applyFilter, microphoneTrack, room.state]);

  return {
    supported,
    enabled,
    pending,
    error,
    setEnabled,
  };
}

export function useInCallMicMonitor() {
  const { microphoneTrack, isMicrophoneEnabled } = useLocalParticipant();
  const { preferences, updatePreferences } = useVoicePreferences();
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const enabled = preferences.micMonitorEnabled;

  useEffect(() => {
    const element = audioRef.current;
    const publication = microphoneTrack;
    const track = publication?.track;

    if (!enabled || !element || !track || !isMicrophoneEnabled) {
      if (element) {
        element.srcObject = null;
        element.pause();
      }
      return;
    }

    const mediaTrack =
      track instanceof LocalAudioTrack ? track.mediaStreamTrack : null;
    if (!mediaTrack) return;

    element.srcObject = new MediaStream([mediaTrack]);
    element.volume = IN_CALL_MONITOR_GAIN;
    void element.play().catch(() => undefined);

    return () => {
      element.srcObject = null;
      element.pause();
    };
  }, [enabled, microphoneTrack, isMicrophoneEnabled]);

  const setEnabled = useCallback(
    (nextEnabled: boolean) => {
      updatePreferences({ micMonitorEnabled: nextEnabled });
    },
    [updatePreferences],
  );

  return { audioRef, enabled, setEnabled };
}
