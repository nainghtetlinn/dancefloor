import type { Keypoints } from "@/stores/useMoveNetStore";
import { useAudioStore } from "../../lib/useAudioStore";
import type { RecordedFrame } from "../../lib/useRecordingStore";

export function interpolateKeypoints(
  a: Keypoints,
  b: Keypoints,
  t: number,
  threshold: number,
): Keypoints {
  const clampedT = Math.max(0, Math.min(1, t));
  return a.map(([ay, ax, aScore], i) => {
    const [by, bx, bScore] = b[i] ?? [0, 0, 0];
    if (aScore >= threshold && bScore >= threshold) {
      return [
        ay + (by - ay) * clampedT,
        ax + (bx - ax) * clampedT,
        Math.min(aScore, bScore),
      ] as [number, number, number];
    }
    return clampedT < 0.5
      ? ([ay, ax, aScore] as [number, number, number])
      : ([by, bx, bScore] as [number, number, number]);
  }) as Keypoints;
}

export interface PlaybackState {
  isPlaying: boolean;
  frameIndex: number;
  interpolatedKeypoints: Keypoints | null;
}

export interface TakePlaybackEngineOptions {
  frames: readonly RecordedFrame[];
  threshold: number;
}

export class TakePlaybackEngine {
  #frames: readonly RecordedFrame[];
  #threshold: number;

  #isPlaying = false;
  #frameIndex = 0;
  #interpolatedKeypoints: Keypoints | null = null;
  #unsubscribeStore: (() => void) | null = null;
  #listeners = new Set<(state: PlaybackState) => void>();

  constructor(options: TakePlaybackEngineOptions) {
    this.#frames = options.frames;
    this.#threshold = options.threshold;
    this.#setupSubscriptions();
  }

  get isPlaying(): boolean {
    return this.#isPlaying;
  }

  get frameIndex(): number {
    return this.#frameIndex;
  }

  get interpolatedKeypoints(): Keypoints | null {
    return this.#interpolatedKeypoints;
  }

  updateConfig(frames: readonly RecordedFrame[], threshold: number): void {
    this.#frames = frames;
    this.#threshold = threshold;
  }

  startPlayback(currentFrameIndex: number): void {
    if (this.#frames.length === 0) return;

    this.#isPlaying = true;

    const isAtEnd = currentFrameIndex >= this.#frames.length - 1;
    const startIndex = isAtEnd ? 0 : currentFrameIndex;

    this.#frameIndex = startIndex;
    const startTs =
      this.#frames[startIndex]?.audioTimestamp ??
      this.#frames[0].audioTimestamp;

    const ws = useAudioStore.getState().ws;
    if (ws) {
      ws.setTime(startTs);
      ws.play();
    }
    this.#notify();
  }

  stopPlayback(): void {
    this.#isPlaying = false;
    const ws = useAudioStore.getState().ws;
    ws?.pause();
    this.#interpolatedKeypoints = null;
    this.#notify();
  }

  destroy(): void {
    this.stopPlayback();
    this.#unsubscribeStore?.();
    this.#unsubscribeStore = null;
    this.#listeners.clear();
  }

  subscribe(listener: (state: PlaybackState) => void): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  #setupSubscriptions(): void {
    // Subscribe to Zustand store currentTime & isPlaying changes
    this.#unsubscribeStore = useAudioStore.subscribe((state, prevState) => {
      // Handle finish / pause from WaveSurfer side
      if (!state.isPlaying && prevState.isPlaying && this.#isPlaying) {
        this.#isPlaying = false;
        this.#frameIndex = Math.max(0, this.#frames.length - 1);
        this.#interpolatedKeypoints = null;
        this.#notify();
        return;
      }

      if (!this.#isPlaying || this.#frames.length === 0) return;

      const current = state.currentTime;
      const endTs = this.#frames[this.#frames.length - 1].audioTimestamp;

      if (current >= endTs) {
        this.#frameIndex = this.#frames.length - 1;
        this.#isPlaying = false;
        useAudioStore.getState().ws?.pause();
        this.#interpolatedKeypoints = null;
        this.#notify();
        return;
      }

      let idx = 0;
      while (
        idx < this.#frames.length - 1 &&
        this.#frames[idx + 1].audioTimestamp <= current
      ) {
        idx++;
      }

      this.#frameIndex = idx;

      const f0 = this.#frames[idx];
      const f1 = this.#frames[idx + 1];
      if (f0 && f1) {
        const span = f1.audioTimestamp - f0.audioTimestamp;
        const t = span > 0 ? (current - f0.audioTimestamp) / span : 0;
        this.#interpolatedKeypoints = interpolateKeypoints(
          f0.keypoints,
          f1.keypoints,
          t,
          this.#threshold,
        );
      } else if (f0) {
        this.#interpolatedKeypoints = f0.keypoints;
      }

      this.#notify();
    });
  }

  #notify(): void {
    const state: PlaybackState = {
      isPlaying: this.#isPlaying,
      frameIndex: this.#frameIndex,
      interpolatedKeypoints: this.#interpolatedKeypoints,
    };
    for (const listener of this.#listeners) {
      listener(state);
    }
  }
}
