"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { HoverHint } from "./hover-hint";
import { SettingsIcon } from "./voice-icons";
import { useVoicePreferences } from "./voice-preferences-context";
import { useVoicePresence } from "./voice-presence-context";
import { labelForAudioDevice } from "@/lib/voice-preferences";

function clampPosition(x: number, y: number, width: number, height: number) {
  const padding = 8;
  const maxX = Math.max(padding, window.innerWidth - width - padding);
  const maxY = Math.max(padding, window.innerHeight - height - padding);
  return {
    x: Math.min(Math.max(padding, x), maxX),
    y: Math.min(Math.max(padding, y), maxY),
  };
}

/** Mic/camera permission + preview — shown inside the gear settings popover. */
export function VoiceDeviceSettings({
  onError,
}: {
  onError?: (message: string | null) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);

  const {
    preferences,
    updatePreferences,
    devices,
    micReady,
    micError,
    previewStream,
    micLevel,
    ensureMicPermission,
    resetMicPreview,
    activeDevices,
  } = useVoicePreferences();
  const { presence } = useVoicePresence();

  const [insecureContext, setInsecureContext] = useState(false);
  const [httpsUrl, setHttpsUrl] = useState("");
  const [requesting, setRequesting] = useState(false);

  useEffect(() => {
    onError?.(micError);
  }, [micError, onError]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const secure = window.isSecureContext;
    setInsecureContext(!secure);
    if (!secure) {
      const host = window.location.hostname;
      setHttpsUrl(`https://${host}${window.location.pathname}`);
    }
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !previewStream) return;
    video.srcObject = previewStream;
    void video.play().catch(() => undefined);
  }, [previewStream]);

  async function requestPermissions() {
    setRequesting(true);
    await ensureMicPermission();
    setRequesting(false);
  }

  async function onInputDeviceChange(event: ChangeEvent<HTMLSelectElement>) {
    updatePreferences({ inputDeviceId: event.target.value });
    if (micReady) {
      setRequesting(true);
      await ensureMicPermission();
      setRequesting(false);
    }
  }

  const meterPercent = Math.min(100, Math.round(micLevel * 100));
  const hasLiveMic =
    Boolean(previewStream?.getAudioTracks()[0]) || activeDevices.inCall;
  const selectedInputId = activeDevices.inputDeviceId ?? preferences.inputDeviceId;
  const selectedOutputId = activeDevices.outputDeviceId ?? preferences.outputDeviceId;
  const inUseInputLabel = labelForAudioDevice(devices.inputs, selectedInputId);
  const inUseOutputLabel = labelForAudioDevice(devices.outputs, selectedOutputId);
  const showingInUse =
    activeDevices.inCall || (micReady && Boolean(activeDevices.inputDeviceId));
  const deviceHint =
    !devices.hasCamera && devices.hasMic
      ? "No camera detected. Microphone-only is available."
      : !devices.hasMic && devices.hasCamera
        ? "No microphone detected. You can still join to listen."
        : !devices.hasMic && !devices.hasCamera
          ? "No microphone or camera detected. You can still listen in voice."
          : null;

  if (insecureContext) {
    return (
      <div className="space-y-3 text-sm">
        <p className="font-medium text-white">HTTPS required for voice</p>
        <p className="text-[#949ba4]">
          Browsers block microphone access on plain HTTP. Open the app over HTTPS.
        </p>
        {httpsUrl && (
          <a
            href={httpsUrl}
            className="inline-block rounded bg-[#5865f2] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4752c4]"
          >
            Open secure URL
          </a>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-4 text-sm text-[#dbdee1]">
        <HoverHint label="Microphone" description="Use your mic when joining voice" block>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={preferences.wantMic}
              onChange={(e) => updatePreferences({ wantMic: e.target.checked })}
              disabled={requesting || !devices.hasMic}
            />
            Microphone
            {!devices.hasMic && <span className="text-xs text-[#949ba4]">(not detected)</span>}
          </label>
        </HoverHint>
        <HoverHint label="Camera" description="Enable camera for future video calls" block>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={preferences.wantCamera}
              onChange={(e) => updatePreferences({ wantCamera: e.target.checked })}
              disabled={requesting || !devices.hasCamera}
            />
            Camera
            {!devices.hasCamera && (
              <span className="text-xs text-[#949ba4]">(not detected)</span>
            )}
          </label>
        </HoverHint>
        <HoverHint label="Join muted" description="Start voice with your mic off" block>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={preferences.joinMuted}
              onChange={(e) => updatePreferences({ joinMuted: e.target.checked })}
            />
            Join muted
          </label>
        </HoverHint>
      </div>

      {deviceHint && <p className="text-xs text-[#faa61a]">{deviceHint}</p>}

      {showingInUse && (
        <div className="space-y-2 rounded border border-[#23a559]/30 bg-[#23a559]/10 p-3 text-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#23a559]">
            {activeDevices.inCall ? "In use (voice call)" : "In use (preview)"}
          </p>
          {preferences.wantMic && (
            <div className="flex items-start justify-between gap-2 text-[#dbdee1]">
              <span className="text-xs text-[#949ba4]">Microphone</span>
              <span className="text-right text-xs font-medium">{inUseInputLabel}</span>
            </div>
          )}
          {(activeDevices.inCall || preferences.outputDeviceId) && (
            <div className="flex items-start justify-between gap-2 text-[#dbdee1]">
              <span className="text-xs text-[#949ba4]">Speaker</span>
              <span className="text-right text-xs font-medium">{inUseOutputLabel}</span>
            </div>
          )}
          {presence.connected && presence.channelName && (
            <p className="text-xs text-[#949ba4]">Channel: {presence.channelName}</p>
          )}
        </div>
      )}

      {devices.inputs.length > 0 && (
        <label className="block text-sm text-[#dbdee1]">
          <span className="mb-1 block text-xs text-[#949ba4]">Input device</span>
          <select
            value={selectedInputId}
            onChange={onInputDeviceChange}
            disabled={requesting || !preferences.wantMic}
            className="w-full rounded bg-[#1e1f22] px-2 py-1.5 text-sm text-white outline-none ring-[#5865f2] focus:ring-1"
          >
            <option value="">System default</option>
            {devices.inputs.map((device) => (
              <option key={device.deviceId} value={device.deviceId}>
                {device.label || `Microphone ${device.deviceId.slice(0, 6)}`}
              </option>
            ))}
          </select>
        </label>
      )}

      {devices.outputs.length > 0 && (
        <label className="block text-sm text-[#dbdee1]">
          <span className="mb-1 block text-xs text-[#949ba4]">Output device</span>
          <select
            value={selectedOutputId}
            onChange={(e) => updatePreferences({ outputDeviceId: e.target.value })}
            className="w-full rounded bg-[#1e1f22] px-2 py-1.5 text-sm text-white outline-none ring-[#5865f2] focus:ring-1"
          >
            <option value="">System default</option>
            {devices.outputs.map((device) => (
              <option key={device.deviceId} value={device.deviceId}>
                {device.label || `Speaker ${device.deviceId.slice(0, 6)}`}
              </option>
            ))}
          </select>
        </label>
      )}

      <div className="space-y-2 rounded bg-[#1e1f22] p-3 text-sm text-[#dbdee1]">
        <p className="text-xs font-semibold uppercase tracking-wide text-[#949ba4]">
          Processing
        </p>
        <HoverHint
          label="Echo cancellation"
          description="Reduce feedback when using speakers"
          block
        >
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={preferences.echoCancellation}
              onChange={(e) => updatePreferences({ echoCancellation: e.target.checked })}
            />
            Echo cancellation
          </label>
        </HoverHint>
        <HoverHint
          label="Browser noise suppression"
          description="Built-in noise filtering from your browser"
          block
        >
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={preferences.noiseSuppression}
              onChange={(e) => updatePreferences({ noiseSuppression: e.target.checked })}
              disabled={preferences.rnnoiseEnabled}
            />
            Browser noise suppression
            {preferences.rnnoiseEnabled && (
              <span className="text-xs text-[#949ba4]">(off while RNNoise is on)</span>
            )}
          </label>
        </HoverHint>
        <HoverHint
          label="Automatic gain"
          description="Boost quiet input — can amplify mouse clicks"
          block
        >
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={preferences.autoGainControl}
              onChange={(e) => updatePreferences({ autoGainControl: e.target.checked })}
            />
            Automatic gain
            <span className="ml-1 text-xs text-[#949ba4]">(can amplify mouse clicks)</span>
          </label>
        </HoverHint>
      </div>

      {!micReady ? (
        <HoverHint
          label="Allow devices"
          description="Grant browser permission to use mic or camera"
          block
        >
          <button
            type="button"
            onClick={requestPermissions}
            disabled={requesting || (!preferences.wantMic && !preferences.wantCamera)}
            className="w-full rounded bg-[#5865f2] px-3 py-2 text-sm font-semibold text-white hover:bg-[#4752c4] disabled:opacity-50"
          >
            {requesting
              ? "Waiting for permission…"
              : preferences.wantMic && preferences.wantCamera
                ? "Allow microphone & camera"
                : preferences.wantMic
                  ? "Allow microphone"
                  : preferences.wantCamera
                    ? "Allow camera"
                    : "Select a device"}
          </button>
        </HoverHint>
      ) : (
        <p className="text-xs text-[#23a559]">Microphone ready for voice.</p>
      )}

      <div className="aspect-video overflow-hidden rounded-lg bg-[#1e1f22]">
        {previewStream?.getVideoTracks()[0] ? (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="mirror h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full min-h-24 items-center justify-center text-xs text-[#949ba4]">
            Camera preview
          </div>
        )}
      </div>

      <div>
        <div className="mb-1 flex items-center justify-between text-xs text-[#949ba4]">
          <span>Input level</span>
          <span>{hasLiveMic && preferences.wantMic ? `${meterPercent}%` : "—"}</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-[#1e1f22]">
          <div
            className="h-full rounded-full bg-[#23a559] transition-[width] duration-75"
            style={{ width: `${meterPercent}%` }}
          />
        </div>
      </div>

      <label className="flex cursor-pointer items-start gap-2 text-sm text-[#dbdee1]">
        <input
          type="checkbox"
          checked={preferences.selfTestLoopback}
          onChange={(e) => updatePreferences({ selfTestLoopback: e.target.checked })}
          disabled={!hasLiveMic || !preferences.wantMic}
          className="mt-1"
        />
        <span>
          <span className="font-medium">Hear yourself (self-test)</span>
          <span className="mt-0.5 block text-xs text-[#949ba4]">
            Use headphones to avoid echo.
          </span>
        </span>
      </label>

      {micReady && (
        <HoverHint label="Reset devices" description="Stop preview and clear device selection" block>
          <button
            type="button"
            onClick={resetMicPreview}
            className="w-full rounded bg-[#383a40] px-3 py-2 text-sm text-white hover:bg-[#404249]"
          >
            Reset devices
          </button>
        </HoverHint>
      )}

      {micError && <p className="text-xs text-[#da373c]">{micError}</p>}
    </div>
  );
}

export function VoiceSettingsMenu({
  label = "Voice & device settings",
  description = "Choose microphone, speaker, and audio processing",
  align = "right",
  children,
}: {
  label?: string;
  description?: string;
  align?: "left" | "right";
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const { ensureMicPermission, preferences, activeDevices, refreshDevices } =
    useVoicePreferences();

  const close = useCallback(() => setOpen(false), []);

  useLayoutEffect(() => {
    if (!open || !buttonRef.current || !panelRef.current) return;
    const buttonRect = buttonRef.current.getBoundingClientRect();
    const panelRect = panelRef.current.getBoundingClientRect();
    const x = align === "right" ? buttonRect.right - panelRect.width : buttonRect.left;
    const y = buttonRect.top - panelRect.height - 8;
    setPosition(
      clampPosition(x, y < 8 ? buttonRect.bottom + 8 : y, panelRect.width, panelRect.height),
    );
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    void refreshDevices();
    if ((preferences.wantMic || preferences.wantCamera) && !activeDevices.inCall) {
      void ensureMicPermission();
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (buttonRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      close();
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open, close, ensureMicPermission, preferences.wantCamera, preferences.wantMic, activeDevices.inCall, refreshDevices]);

  return (
    <>
      <HoverHint label={label} description={description} side="top">
        <button
          ref={buttonRef}
          type="button"
          aria-label={label}
          aria-expanded={open}
          onClick={() => setOpen((prev) => !prev)}
          className="flex h-8 w-8 items-center justify-center rounded text-[#b5bac1] transition hover:bg-[#3f4147] hover:text-[#dbdee1]"
        >
          <SettingsIcon className="h-5 w-5" />
        </button>
      </HoverHint>

      {open &&
        createPortal(
          <div
            ref={panelRef}
            role="dialog"
            aria-label={label}
            className="fixed z-[100] max-h-[min(80vh,560px)] w-80 overflow-y-auto rounded-lg border border-[#1f2023] bg-[#111214] p-4 shadow-xl"
            style={{ left: position.x, top: position.y }}
          >
            <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-[#949ba4]">
              Voice &amp; devices
            </p>
            <VoiceDeviceSettings />
            <div className="mt-4 border-t border-[#1f2023] pt-4">
              <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-[#949ba4]">
                In call
              </p>
              <div id="voice-in-call-settings-slot">
                <p className="text-xs text-[#949ba4]">
                  Join a voice channel for noise removal and mic monitor.
                </p>
              </div>
            </div>
            {children}
          </div>,
          document.body,
        )}
    </>
  );
}
