import {
  Track,
  type AudioProcessorOptions,
  type TrackProcessor,
} from "livekit-client";
import { VOICE_AUDIO_SAMPLE_RATE } from "@/lib/voice-audio";

export const RNNOISE_PROCESSOR_NAME = "rnnoise-noise-suppressor";

const ASSET_BASE = "/rnnoise";

type SuppressorModule = typeof import("@sapphi-red/web-noise-suppressor");

let suppressorModulePromise: Promise<SuppressorModule> | null = null;
let wasmBinaryPromise: Promise<ArrayBuffer> | null = null;
const loadedWorkletContexts = new WeakSet<AudioContext>();

type TrackWithAudioContext = {
  audioContext?: AudioContext;
};

export function isRnnoiseSupported() {
  return (
    typeof window !== "undefined" &&
    typeof AudioWorkletNode !== "undefined" &&
    typeof AudioContext !== "undefined"
  );
}

async function loadSuppressorModule() {
  if (!suppressorModulePromise) {
    suppressorModulePromise = import("@sapphi-red/web-noise-suppressor");
  }
  return suppressorModulePromise;
}

async function loadWasmBinary() {
  if (!wasmBinaryPromise) {
    const { loadRnnoise } = await loadSuppressorModule();
    wasmBinaryPromise = loadRnnoise({
      url: `${ASSET_BASE}/rnnoise.wasm`,
      simdUrl: `${ASSET_BASE}/rnnoise_simd.wasm`,
    });
  }
  return wasmBinaryPromise;
}

async function ensureWorkletModule(audioContext: AudioContext) {
  if (!audioContext?.audioWorklet) {
    throw new Error("AudioContext is not available for RNNoise");
  }
  await loadWasmBinary();
  if (!loadedWorkletContexts.has(audioContext)) {
    await audioContext.audioWorklet.addModule(`${ASSET_BASE}/rnnoiseWorklet.js`);
    loadedWorkletContexts.add(audioContext);
  }
}

export class RnnoiseTrackProcessor
  implements TrackProcessor<Track.Kind.Audio, AudioProcessorOptions>
{
  name = RNNOISE_PROCESSOR_NAME;
  processedTrack?: MediaStreamTrack;

  private source?: MediaStreamAudioSourceNode;
  private rnnoise?: InstanceType<SuppressorModule["RnnoiseWorkletNode"]>;
  private destination?: MediaStreamAudioDestinationNode;
  private audioContext?: AudioContext;
  private ownsAudioContext = false;

  async init(opts: AudioProcessorOptions) {
    await this.rebuildGraph(opts);
  }

  async restart(opts: AudioProcessorOptions) {
    await this.teardownNodes();
    await this.rebuildGraph(opts);
  }

  async destroy() {
    await this.teardownNodes();
    if (this.ownsAudioContext && this.audioContext) {
      await this.audioContext.close().catch(() => undefined);
    }
    this.audioContext = undefined;
    this.ownsAudioContext = false;
    this.processedTrack = undefined;
  }

  private resolveAudioContext(opts: AudioProcessorOptions): AudioContext {
    if (opts.audioContext?.audioWorklet) {
      this.audioContext = opts.audioContext;
      this.ownsAudioContext = false;
      return opts.audioContext;
    }

    if (this.audioContext?.state !== "closed" && this.audioContext?.audioWorklet) {
      return this.audioContext;
    }

    const fromTrack = (opts.localTrack as TrackWithAudioContext | undefined)
      ?.audioContext;
    if (
      fromTrack &&
      fromTrack.state !== "closed" &&
      fromTrack.audioWorklet
    ) {
      this.audioContext = fromTrack;
      this.ownsAudioContext = false;
      return fromTrack;
    }

    this.audioContext = new AudioContext({ sampleRate: VOICE_AUDIO_SAMPLE_RATE });
    this.ownsAudioContext = true;
    return this.audioContext;
  }

  private async rebuildGraph(opts: AudioProcessorOptions) {
    const { RnnoiseWorkletNode } = await loadSuppressorModule();
    const audioContext = this.resolveAudioContext(opts);
    await ensureWorkletModule(audioContext);

    const wasmBinary = await loadWasmBinary();
    const inputStream = new MediaStream([opts.track]);

    this.source = audioContext.createMediaStreamSource(inputStream);
    this.destination = audioContext.createMediaStreamDestination();
    this.rnnoise = new RnnoiseWorkletNode(audioContext, {
      maxChannels: 1,
      wasmBinary,
    });

    this.source.connect(this.rnnoise);
    this.rnnoise.connect(this.destination);
    this.processedTrack = this.destination.stream.getAudioTracks()[0];
  }

  private async teardownNodes() {
    this.source?.disconnect();
    this.rnnoise?.disconnect();
    this.rnnoise?.destroy();
    this.destination?.disconnect();

    this.source = undefined;
    this.rnnoise = undefined;
    this.destination = undefined;
  }
}

export function createRnnoiseProcessor() {
  return new RnnoiseTrackProcessor();
}
