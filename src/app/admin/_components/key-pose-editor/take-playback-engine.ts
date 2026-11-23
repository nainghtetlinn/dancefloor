import type { Keypoints } from "@/stores/useMoveNetStore";
import type { TimelineTransport } from "../../lib/timeline-transport";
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
  transport: TimelineTransport;
  frames: readonly RecordedFrame[];
  threshold: number;
}

export class TakePlaybackEngine {
  #transport: TimelineTransport;
  #frames: readonly RecordedFrame[];
  #threshold: number;

  #frameIndex = 0;
  #interpolatedKeypoints: Keypoints | null = null;
  #unsubscribers: Array<() => void> = [];
  #listeners = new Set<(state: PlaybackState) => void>();

  constructor(options: TakePlaybackEngineOptions) {
    this.#transport = options.transport;
    this.#frames = options.frames;
    this.#threshold = options.threshold;

    this.#setupSubscriptions();
  }

  get isPlaying(): boolean {
    return this.#transport.isPlaying;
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

    const isAtEnd = currentFrameIndex >= this.#frames.length - 1;
    const startIndex = isAtEnd ? 0 : currentFrameIndex;

    this.#frameIndex = startIndex;
    const startTs =
      this.#frames[startIndex]?.audioTimestamp ??
      this.#frames[0].audioTimestamp;

    this.#transport.seek(startTs, "user");
    this.#transport.play();
    this.#notify();
  }

  stopPlayback(): void {
    this.#transport.pause();
    this.#interpolatedKeypoints = null;
    this.#notify();
  }

  destroy(): void {
    this.stopPlayback();
    for (const unsub of this.#unsubscribers) {
      unsub();
    }
    this.#unsubscribers = [];
    this.#listeners.clear();
  }

  subscribe(listener: (state: PlaybackState) => void): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  #setupSubscriptions(): void {
    const unsubTime = this.#transport.onTimeUpdate((current) => {
      if (!this.isPlaying || this.#frames.length === 0) return;

      const endTs = this.#frames[this.#frames.length - 1].audioTimestamp;
      if (current >= endTs) {
        this.#frameIndex = this.#frames.length - 1;
        this.stopPlayback();
        return;
      }

      let idx = 0;
      while (
        idx < this.#frames.length - 2 &&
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

    const unsubFinish = this.#transport.onFinish(() => {
      if (this.isPlaying) {
        this.#frameIndex = Math.max(0, this.#frames.length - 1);
        this.stopPlayback();
      }
    });

    this.#unsubscribers.push(unsubTime, unsubFinish);
  }

  #notify(): void {
    const state: PlaybackState = {
      isPlaying: this.isPlaying,
      frameIndex: this.#frameIndex,
      interpolatedKeypoints: this.#interpolatedKeypoints,
    };
    for (const listener of this.#listeners) {
      listener(state);
    }
  }
}
