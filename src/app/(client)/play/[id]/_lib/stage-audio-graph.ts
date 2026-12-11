import { musicVolumeToGain } from "./play-stage-session";
import { DEFAULT_ANALYSER_FFT_SIZE } from "./stage-audio-analyzer";

export interface AudioMediaElementLike {
  muted: boolean;
  volume: number;
}

export interface MediaElementSourceLike {
  connect(destination: unknown): unknown;
}

export interface AnalyserNodeLike {
  fftSize: number;
  smoothingTimeConstant: number;
  frequencyBinCount: number;
  connect(destination: unknown): unknown;
  getByteFrequencyData(array: Uint8Array<ArrayBuffer>): void;
}

export interface GainNodeLike {
  gain: { value: number };
  connect(destination: unknown): unknown;
}

export interface AudioContextLike {
  readonly state: AudioContextState;
  readonly sampleRate: number;
  readonly destination: unknown;
  createMediaElementSource(
    mediaElement: AudioMediaElementLike,
  ): MediaElementSourceLike;
  createAnalyser(): AnalyserNodeLike;
  createGain(): GainNodeLike;
  resume(): Promise<void>;
  suspend(): Promise<void>;
  close(): Promise<void>;
}

export type StageAudioGraphStatus = "idle" | "active" | "fallback";

export interface AudioFrequencySample {
  bins: Uint8Array;
  sampleRate: number;
}

export interface StageAudioGraphController {
  getStatus(): StageAudioGraphStatus;
  ensureActive(): Promise<boolean>;
  setVolume(musicVolume: number, muted: boolean): void;
  sampleFrequencyData(): AudioFrequencySample | null;
  dispose(): void;
}

export interface CreateStageAudioGraphOptions {
  mediaElement: AudioMediaElementLike;
  createAudioContext?: () => AudioContextLike | null;
  fftSize?: number;
}

interface BoundMediaAudioGraph {
  audioCtx: AudioContextLike;
  analyser: AnalyserNodeLike;
  gainNode: GainNodeLike;
  frequencyBins: Uint8Array<ArrayBuffer>;
}

// MediaElementAudioSourceNode permanently binds an HTMLMediaElement to its AudioContext,
// so preserve the graph per media element across React/Next.js <Activity> hide/restore cycles.
const boundMediaGraphs = new WeakMap<
  AudioMediaElementLike,
  BoundMediaAudioGraph
>();

function defaultCreateAudioContext(): AudioContextLike | null {
  if (typeof window === "undefined") return null;
  const AudioCtx =
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (typeof AudioCtx !== "function") return null;
  return new AudioCtx() as unknown as AudioContextLike;
}

/**
 * Manages a Web Audio `MediaElementAudioSourceNode -> AnalyserNode -> GainNode`
 * graph so Play Stage mute/volume changes act downstream of frequency analysis,
 * with automatic fallback to native `<video>` audio controls if Web Audio fails.
 */
export function createStageAudioGraphController({
  mediaElement,
  createAudioContext = defaultCreateAudioContext,
  fftSize = DEFAULT_ANALYSER_FFT_SIZE,
}: CreateStageAudioGraphOptions): StageAudioGraphController {
  const existingGraph = boundMediaGraphs.get(mediaElement) ?? null;
  let status: StageAudioGraphStatus = existingGraph ? "active" : "idle";
  let boundGraph: BoundMediaAudioGraph | null = existingGraph;
  let pendingActivation: Promise<boolean> | null = null;
  let disposed = false;
  let currentVolume = 100;
  let currentMuted = false;

  const syncOutputVolume = () => {
    const gain = musicVolumeToGain(currentVolume, currentMuted);
    if (status === "active" && boundGraph) {
      // Keep the upstream media element unmuted at full scale so AnalyserNode stays live
      mediaElement.muted = false;
      mediaElement.volume = 1;
      boundGraph.gainNode.gain.value = gain;
      return;
    }

    mediaElement.muted = currentMuted;
    mediaElement.volume = gain;
  };

  const teardownAudioGraph = (mode: "close" | "suspend") => {
    if (!boundGraph) return;
    const ctx = boundGraph.audioCtx;
    if (mode === "close") {
      boundMediaGraphs.delete(mediaElement);
      boundGraph = null;
      void ctx.close().catch(() => {});
      return;
    }
    void ctx.suspend().catch(() => {});
  };

  const enterFallback = (orphanCtx?: AudioContextLike | null) => {
    status = "fallback";
    teardownAudioGraph("close");
    if (orphanCtx) {
      void orphanCtx.close().catch(() => {});
    }
    syncOutputVolume();
  };

  const activate = async (): Promise<boolean> => {
    if (disposed || status === "fallback") {
      return false;
    }

    if (boundGraph) {
      if (boundGraph.audioCtx.state === "suspended") {
        try {
          await boundGraph.audioCtx.resume();
        } catch {
          return false;
        }
      }
      if (disposed || boundGraph.audioCtx.state !== "running") {
        return false;
      }
      status = "active";
      syncOutputVolume();
      return true;
    }

    let ctx: AudioContextLike | null = null;
    try {
      ctx = createAudioContext();
      if (!ctx) {
        enterFallback();
        return false;
      }

      if (ctx.state === "suspended") {
        await ctx.resume();
      }

      if (disposed) {
        void ctx.close().catch(() => {});
        return false;
      }

      if (ctx.state !== "running") {
        enterFallback(ctx);
        return false;
      }

      const source = ctx.createMediaElementSource(mediaElement);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = fftSize;
      analyser.smoothingTimeConstant = 0.72;

      const gainNode = ctx.createGain();
      source.connect(analyser);
      analyser.connect(gainNode);
      gainNode.connect(ctx.destination);

      const graph: BoundMediaAudioGraph = {
        audioCtx: ctx,
        analyser,
        gainNode,
        frequencyBins: new Uint8Array(
          new ArrayBuffer(analyser.frequencyBinCount),
        ),
      };
      boundMediaGraphs.set(mediaElement, graph);
      boundGraph = graph;
      status = "active";
      syncOutputVolume();
      return true;
    } catch {
      enterFallback(ctx);
      return false;
    }
  };

  if (existingGraph) {
    syncOutputVolume();
  }

  return {
    getStatus: () => status,
    ensureActive: () => {
      disposed = false;
      if (!pendingActivation) {
        pendingActivation = activate().finally(() => {
          pendingActivation = null;
        });
      }
      return pendingActivation;
    },
    setVolume(musicVolume, muted) {
      currentVolume = musicVolume;
      currentMuted = muted;
      syncOutputVolume();
    },
    sampleFrequencyData() {
      if (
        status !== "active" ||
        !boundGraph ||
        boundGraph.audioCtx.state !== "running"
      ) {
        return null;
      }
      boundGraph.analyser.getByteFrequencyData(boundGraph.frequencyBins);
      return {
        bins: boundGraph.frequencyBins,
        sampleRate: boundGraph.audioCtx.sampleRate,
      };
    },
    dispose() {
      disposed = true;
      pendingActivation = null;
      teardownAudioGraph("suspend");
    },
  };
}
