export type VoicePreferences = {
  wantMic: boolean;
  wantCamera: boolean;
  inputDeviceId: string;
  outputDeviceId: string;
  echoCancellation: boolean;
  noiseSuppression: boolean;
  autoGainControl: boolean;
  rnnoiseEnabled: boolean;
  micMonitorEnabled: boolean;
  selfTestLoopback: boolean;
  joinMuted: boolean;
};

export type ActiveAudioDevices = {
  inputDeviceId: string | null;
  outputDeviceId: string | null;
  /** True when values come from the LiveKit room (in voice). */
  inCall: boolean;
};

export const emptyActiveAudioDevices: ActiveAudioDevices = {
  inputDeviceId: null,
  outputDeviceId: null,
  inCall: false,
};

const STORAGE_KEY = "guildchat-voice-preferences";

export const defaultVoicePreferences: VoicePreferences = {
  wantMic: true,
  wantCamera: false,
  inputDeviceId: "",
  outputDeviceId: "",
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: false,
  rnnoiseEnabled: true,
  micMonitorEnabled: false,
  selfTestLoopback: false,
  joinMuted: false,
};

export function loadVoicePreferences(): VoicePreferences {
  if (typeof window === "undefined") return defaultVoicePreferences;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultVoicePreferences;
    const parsed = JSON.parse(raw) as Partial<VoicePreferences>;
    return { ...defaultVoicePreferences, ...parsed };
  } catch {
    return defaultVoicePreferences;
  }
}

export function saveVoicePreferences(preferences: VoicePreferences) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
  } catch {
    /* ignore quota errors */
  }
}

export function buildMicConstraints(
  preferences: VoicePreferences,
): MediaTrackConstraints {
  const deviceId = preferences.inputDeviceId.trim();
  return {
    ...(deviceId ? { deviceId: { ideal: deviceId } } : {}),
    echoCancellation: preferences.echoCancellation,
    noiseSuppression: preferences.noiseSuppression,
    autoGainControl: preferences.autoGainControl,
    sampleRate: 48_000,
    channelCount: 1,
  };
}

export function buildLiveKitCaptureDefaults(preferences: VoicePreferences) {
  const deviceId = preferences.inputDeviceId.trim();
  return {
    ...(deviceId ? { deviceId } : {}),
    echoCancellation: preferences.echoCancellation,
    noiseSuppression: preferences.rnnoiseEnabled
      ? false
      : preferences.noiseSuppression,
    autoGainControl: preferences.autoGainControl,
    voiceIsolation: true,
    sampleRate: 48_000,
    channelCount: 1,
  };
}

export function labelForAudioDevice(
  devices: MediaDeviceInfo[],
  deviceId: string | null | undefined,
  fallback = "System default",
) {
  if (!deviceId) return fallback;
  const match = devices.find((device) => device.deviceId === deviceId);
  if (match?.label) return match.label;
  return `Device ${deviceId.slice(0, 8)}…`;
}
