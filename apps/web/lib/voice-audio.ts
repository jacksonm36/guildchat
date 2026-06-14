import { AudioPresets, type RoomOptions } from "livekit-client";

/** Browser capture constraints for voice — echo cancel, noise suppression, AGC. */
export const MIC_CAPTURE_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: false,
  sampleRate: 48_000,
  channelCount: 1,
};

/** LiveKit capture when RNNoise post-processor is active (avoid double suppression). */
export const MIC_CAPTURE_WITH_RNNOISE: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: false,
  autoGainControl: false,
  sampleRate: 48_000,
  channelCount: 1,
};

/** LiveKit room tuning — wideband mono voice with higher Opus bitrate. */
export const voiceRoomOptions: RoomOptions = {
  adaptiveStream: true,
  dynacast: true,
  audioCaptureDefaults: {
    echoCancellation: true,
    noiseSuppression: false,
    autoGainControl: false,
    voiceIsolation: true,
    sampleRate: 48_000,
    channelCount: 1,
  },
  publishDefaults: {
    audioPreset: AudioPresets.musicHighQuality,
    dtx: false,
    red: true,
  },
};

/** Self-test loopback volume — keep low to reduce speaker→mic feedback. */
export const SELF_TEST_LOOPBACK_GAIN = 0.22;

/** In-call mic monitor volume. */
export const IN_CALL_MONITOR_GAIN = 0.22;

/** Web Audio sample rate expected by RNNoise worklet. */
export const VOICE_AUDIO_SAMPLE_RATE = 48_000;
