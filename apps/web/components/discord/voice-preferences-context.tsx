"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  buildMicConstraints,
  defaultVoicePreferences,
  emptyActiveAudioDevices,
  loadVoicePreferences,
  saveVoicePreferences,
  type ActiveAudioDevices,
  type VoicePreferences,
} from "@/lib/voice-preferences";
import { VOICE_AUDIO_SAMPLE_RATE, SELF_TEST_LOOPBACK_GAIN } from "@/lib/voice-audio";

type MediaDevicesSnapshot = {
  inputs: MediaDeviceInfo[];
  outputs: MediaDeviceInfo[];
  hasMic: boolean;
  hasCamera: boolean;
};

type VoicePreferencesContextValue = {
  preferences: VoicePreferences;
  updatePreferences: (patch: Partial<VoicePreferences>) => void;
  devices: MediaDevicesSnapshot;
  refreshDevices: () => Promise<void>;
  micReady: boolean;
  micError: string | null;
  previewStream: MediaStream | null;
  micLevel: number;
  ensureMicPermission: (options?: { keepPreview?: boolean }) => Promise<boolean>;
  resetMicPreview: () => void;
  activeDevices: ActiveAudioDevices;
  updateActiveDevices: (patch: Partial<ActiveAudioDevices>) => void;
  clearActiveDevices: () => void;
  setInCallMicTrack: (track: MediaStreamTrack | null) => void;
};

const emptyDevices: MediaDevicesSnapshot = {
  inputs: [],
  outputs: [],
  hasMic: false,
  hasCamera: false,
};

const VoicePreferencesContext = createContext<VoicePreferencesContextValue | null>(
  null,
);

function mediaErrorMessage(error: unknown, device: "microphone" | "camera") {
  const label = device === "microphone" ? "microphone" : "camera";
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError") {
      return `Permission denied for ${label}. Allow access in the browser prompt or site settings.`;
    }
    if (error.name === "NotFoundError") {
      return `No ${label} found on this device.`;
    }
    if (error.name === "NotReadableError") {
      return `${label[0]!.toUpperCase()}${label.slice(1)} is in use by another application.`;
    }
    if (error.name === "SecurityError") {
      return "Browser blocked access. HTTPS may be required for this address.";
    }
    return error.message;
  }
  return `Could not access ${label}.`;
}

function stopStream(stream: MediaStream | null) {
  stream?.getTracks().forEach((track) => track.stop());
}

export function VoicePreferencesProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferencesState] = useState(() =>
    typeof window !== "undefined" ? loadVoicePreferences() : defaultVoicePreferences,
  );
  const [devices, setDevices] = useState<MediaDevicesSnapshot>(emptyDevices);
  const [micReady, setMicReady] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [previewStream, setPreviewStream] = useState<MediaStream | null>(null);
  const [micLevel, setMicLevel] = useState(0);
  const [activeDevices, setActiveDevices] = useState<ActiveAudioDevices>(
    emptyActiveAudioDevices,
  );
  const [inCallMicTrack, setInCallMicTrackState] = useState<MediaStreamTrack | null>(
    null,
  );

  const streamRef = useRef<MediaStream | null>(null);
  const previewAudioCtxRef = useRef<AudioContext | null>(null);
  const previewSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const loopbackSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const loopbackGainRef = useRef<GainNode | null>(null);
  const meterRafRef = useRef<number | null>(null);
  const ensureInFlightRef = useRef<Promise<boolean> | null>(null);
  const hydratedRef = useRef(false);

  const cleanupMeter = useCallback(() => {
    if (meterRafRef.current !== null) {
      cancelAnimationFrame(meterRafRef.current);
      meterRafRef.current = null;
    }
  }, []);

  const disconnectSelfTestLoopback = useCallback(() => {
    loopbackGainRef.current?.disconnect();
    loopbackSourceRef.current?.disconnect();
    loopbackGainRef.current = null;
    loopbackSourceRef.current = null;
  }, []);

  const cleanupPreviewAudio = useCallback(() => {
    cleanupMeter();
    disconnectSelfTestLoopback();
    previewSourceRef.current?.disconnect();
    previewSourceRef.current = null;
    previewAudioCtxRef.current?.close().catch(() => undefined);
    previewAudioCtxRef.current = null;
  }, [cleanupMeter, disconnectSelfTestLoopback]);

  const ensurePreviewAudioContext = useCallback(async () => {
    let ctx = previewAudioCtxRef.current;
    if (!ctx || ctx.state === "closed") {
      ctx = new AudioContext({ sampleRate: VOICE_AUDIO_SAMPLE_RATE });
      previewAudioCtxRef.current = ctx;
    }
    if (ctx.state === "suspended") {
      await ctx.resume();
    }
    return ctx;
  }, []);

  const getMonitorTrack = useCallback((): MediaStreamTrack | null => {
    const previewTrack = previewStream?.getAudioTracks()[0] ?? streamRef.current?.getAudioTracks()[0];
    if (previewTrack && previewTrack.readyState === "live") return previewTrack;
    if (inCallMicTrack && inCallMicTrack.readyState === "live") return inCallMicTrack;
    return null;
  }, [previewStream, inCallMicTrack]);

  const syncSelfTestLoopback = useCallback(async () => {
    disconnectSelfTestLoopback();
    if (!preferences.selfTestLoopback) return;

    const track = getMonitorTrack();
    if (!track) return;

    try {
      const ctx = await ensurePreviewAudioContext();
      const source = ctx.createMediaStreamSource(new MediaStream([track]));
      const gain = ctx.createGain();
      gain.gain.value = SELF_TEST_LOOPBACK_GAIN;
      source.connect(gain);
      gain.connect(ctx.destination);
      loopbackSourceRef.current = source;
      loopbackGainRef.current = gain;
    } catch {
      /* loopback is best-effort */
    }
  }, [
    disconnectSelfTestLoopback,
    ensurePreviewAudioContext,
    getMonitorTrack,
    preferences.selfTestLoopback,
  ]);

  const setInCallMicTrack = useCallback((track: MediaStreamTrack | null) => {
    setInCallMicTrackState(track);
  }, []);

  const resetMicPreview = useCallback(() => {
    cleanupPreviewAudio();
    stopStream(streamRef.current);
    streamRef.current = null;
    setPreviewStream(null);
    setMicReady(false);
    setMicLevel(0);
    setMicError(null);
    setActiveDevices(emptyActiveAudioDevices);
  }, [cleanupPreviewAudio]);

  const updateActiveDevices = useCallback((patch: Partial<ActiveAudioDevices>) => {
    setActiveDevices((prev) => ({ ...prev, ...patch }));
  }, []);

  const clearActiveDevices = useCallback(() => {
    setActiveDevices(emptyActiveAudioDevices);
  }, []);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) {
      setDevices(emptyDevices);
      return;
    }
    const listed = await navigator.mediaDevices.enumerateDevices();
    setDevices({
      inputs: listed.filter((device) => device.kind === "audioinput"),
      outputs: listed.filter((device) => device.kind === "audiooutput"),
      hasMic: listed.some((device) => device.kind === "audioinput"),
      hasCamera: listed.some((device) => device.kind === "videoinput"),
    });
  }, []);

  const startMeter = useCallback(
    async (stream: MediaStream) => {
      cleanupMeter();
      previewSourceRef.current?.disconnect();
      previewSourceRef.current = null;

      const audioTrack = stream.getAudioTracks()[0];
      if (!audioTrack) return;

      const ctx = await ensurePreviewAudioContext();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.4;
      source.connect(analyser);
      previewSourceRef.current = source;

      const data = new Uint8Array(analyser.fftSize);
      const tick = () => {
        analyser.getByteTimeDomainData(data);
        let peak = 0;
        for (const value of data) {
          const sample = Math.abs((value - 128) / 128);
          if (sample > peak) peak = sample;
        }
        setMicLevel(peak);
        meterRafRef.current = requestAnimationFrame(tick);
      };
      tick();
    },
    [cleanupMeter, ensurePreviewAudioContext],
  );

  const updatePreferences = useCallback((patch: Partial<VoicePreferences>) => {
    setPreferencesState((prev) => {
      const next = { ...prev, ...patch };
      saveVoicePreferences(next);
      return next;
    });
  }, []);

  const ensureMicPermission = useCallback(async (options?: { keepPreview?: boolean }) => {
    const keepPreview = options?.keepPreview ?? true;
    if (ensureInFlightRef.current) return ensureInFlightRef.current;

    const run = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setMicError("Media devices are not supported in this browser.");
        setMicReady(false);
        return false;
      }

      setMicError(null);

      if (!preferences.wantMic && !preferences.wantCamera) {
        setMicReady(true);
        return true;
      }

      try {
        stopStream(streamRef.current);
        streamRef.current = null;
        cleanupPreviewAudio();

        const stream = new MediaStream();
        const warnings: string[] = [];

        if (preferences.wantMic) {
          try {
            const audioStream = await navigator.mediaDevices.getUserMedia({
              audio: buildMicConstraints(preferences),
              video: false,
            });
            for (const track of audioStream.getAudioTracks()) {
              stream.addTrack(track);
            }
          } catch (error) {
            warnings.push(mediaErrorMessage(error, "microphone"));
          }
        }

        if (preferences.wantCamera) {
          try {
            const videoStream = await navigator.mediaDevices.getUserMedia({
              audio: false,
              video: preferences.inputDeviceId
                ? { deviceId: { ideal: preferences.inputDeviceId } }
                : true,
            });
            for (const track of videoStream.getVideoTracks()) {
              stream.addTrack(track);
            }
          } catch (error) {
            warnings.push(mediaErrorMessage(error, "camera"));
          }
        }

        if (stream.getTracks().length === 0) {
          setMicError(warnings.join(" ") || "No media devices available.");
          setMicReady(false);
          return false;
        }

        if (!keepPreview) {
          stopStream(stream);
          setPreviewStream(null);
          setMicLevel(0);
          cleanupPreviewAudio();
        } else {
          streamRef.current = stream;
          setPreviewStream(stream);
          if (stream.getAudioTracks()[0]) {
            void startMeter(stream);
          }
        }

        const previewInputId = stream.getAudioTracks()[0]?.getSettings().deviceId ?? null;
        if (previewInputId) {
          updateActiveDevices({
            inputDeviceId: previewInputId,
            inCall: false,
          });
        }

        setMicReady(true);
        if (warnings.length > 0) {
          setMicError(warnings.join(" "));
        }

        await refreshDevices();
        return true;
      } catch (error) {
        setMicError(mediaErrorMessage(error, "microphone"));
        setMicReady(false);
        return false;
      }
    };

    ensureInFlightRef.current = run().finally(() => {
      ensureInFlightRef.current = null;
    });
    return ensureInFlightRef.current;
  }, [
    cleanupPreviewAudio,
    preferences,
    refreshDevices,
    startMeter,
    updateActiveDevices,
  ]);

  useEffect(() => {
    const track = getMonitorTrack();
    if (track) {
      void startMeter(new MediaStream([track]));
      return;
    }
    cleanupMeter();
    setMicLevel(0);
  }, [cleanupMeter, getMonitorTrack, previewStream, inCallMicTrack, startMeter]);

  useEffect(() => {
    void syncSelfTestLoopback();
  }, [syncSelfTestLoopback, previewStream, inCallMicTrack]);

  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;
    void refreshDevices();
  }, [refreshDevices]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.permissions?.query) return;
    let cancelled = false;

    void navigator.permissions
      .query({ name: "microphone" as PermissionName })
      .then((status) => {
        if (cancelled || status.state !== "granted") return;
        void ensureMicPermission();
      })
      .catch(() => undefined);

    const onDeviceChange = () => {
      void refreshDevices();
    };
    navigator.mediaDevices?.addEventListener("devicechange", onDeviceChange);

    return () => {
      cancelled = true;
      navigator.mediaDevices?.removeEventListener("devicechange", onDeviceChange);
    };
  }, [ensureMicPermission, refreshDevices]);

  useEffect(() => {
    return () => {
      disconnectSelfTestLoopback();
      cleanupPreviewAudio();
      stopStream(streamRef.current);
    };
  }, [cleanupPreviewAudio, disconnectSelfTestLoopback]);

  const value = useMemo(
    () => ({
      preferences,
      updatePreferences,
      devices,
      refreshDevices,
      micReady,
      micError,
      previewStream,
      micLevel,
      ensureMicPermission,
      resetMicPreview,
      activeDevices,
      updateActiveDevices,
      clearActiveDevices,
      setInCallMicTrack,
    }),
    [
      preferences,
      updatePreferences,
      devices,
      refreshDevices,
      micReady,
      micError,
      previewStream,
      micLevel,
      ensureMicPermission,
      resetMicPreview,
      activeDevices,
      updateActiveDevices,
      clearActiveDevices,
      setInCallMicTrack,
    ],
  );

  return (
    <VoicePreferencesContext.Provider value={value}>
      {children}
    </VoicePreferencesContext.Provider>
  );
}

export function useVoicePreferences() {
  const context = useContext(VoicePreferencesContext);
  if (!context) {
    throw new Error("useVoicePreferences must be used within VoicePreferencesProvider");
  }
  return context;
}
