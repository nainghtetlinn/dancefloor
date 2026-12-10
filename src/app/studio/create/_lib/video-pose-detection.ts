import type { Keypoints } from "@/stores/useMoveNetStore";

export interface SeekableVideoElement {
  currentTime: number;
  readonly duration: number;
  readonly paused: boolean;
  readonly readyState: number;
  pause: () => void;
  addEventListener: (event: string, listener: () => void) => void;
  removeEventListener: (event: string, listener: () => void) => void;
}

export interface SeekVideoOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface DetectPoseAtTimestampOptions<
  TVideo extends SeekableVideoElement = HTMLVideoElement,
> {
  video: TVideo;
  timestamp: number;
  detectFrame: (video: TVideo) => Promise<Keypoints | null>;
  ensureModelReady?: () => Promise<boolean>;
  signal?: AbortSignal;
}

export interface BatchDetectionTarget {
  id: string;
  timestamp: number;
}

export interface DetectPosesBatchOptions<
  TVideo extends SeekableVideoElement = HTMLVideoElement,
> {
  video: TVideo;
  targets: readonly BatchDetectionTarget[];
  detectFrame: (video: TVideo) => Promise<Keypoints | null>;
  ensureModelReady?: () => Promise<boolean>;
  onPoseDetected?: (id: string, keypoints: Keypoints | null) => void;
  signal?: AbortSignal;
}

export interface DetectPosesBatchSummary {
  total: number;
  detectedCount: number;
  failedCount: number;
  aborted: boolean;
}

const ON_FRAME_EPSILON_SEC = 0.005;
const DEFAULT_SEEK_TIMEOUT_MS = 5_000;

function clampTimestamp(timestamp: number, duration: number): number {
  const safe = Number.isFinite(timestamp) ? Math.max(0, timestamp) : 0;
  return Number.isFinite(duration) && duration > 0
    ? Math.min(duration, safe)
    : safe;
}

/**
 * Pauses playback if needed and seeks a `<video>` element to `timestamp`,
 * resolving once the target frame is decoded (`seeked` + `readyState >= 2`).
 */
export async function seekVideoToTimestamp(
  video: SeekableVideoElement,
  timestamp: number,
  options?: SeekVideoOptions,
): Promise<void> {
  if (options?.signal?.aborted) {
    throw new Error("Video seek aborted.");
  }

  if (!video.paused) {
    video.pause();
  }

  const targetTime = clampTimestamp(timestamp, video.duration);
  if (
    Math.abs(video.currentTime - targetTime) <= ON_FRAME_EPSILON_SEC &&
    video.readyState >= 2
  ) {
    return;
  }

  const timeoutMs = options?.timeoutMs ?? DEFAULT_SEEK_TIMEOUT_MS;

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let canPlayListener: (() => void) | null = null;

    const cleanup = () => {
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
      if (canPlayListener) {
        video.removeEventListener("canplay", canPlayListener);
        canPlayListener = null;
      }
      video.removeEventListener("seeked", handleSeeked);
      video.removeEventListener("error", handleError);
      options?.signal?.removeEventListener("abort", handleAbort);
    };

    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (err) {
        reject(err);
      } else {
        resolve();
      }
    };

    const handleSeeked = () => {
      if (video.readyState >= 2) {
        finish();
        return;
      }
      canPlayListener = () => {
        finish();
      };
      video.addEventListener("canplay", canPlayListener);
    };

    const handleError = () => {
      finish(new Error("Video seek failed."));
    };

    const handleAbort = () => {
      finish(new Error("Video seek aborted."));
    };

    if (timeoutMs > 0) {
      timerId = setTimeout(() => {
        finish(new Error("Timed out seeking video frame."));
      }, timeoutMs);
    }

    options?.signal?.addEventListener("abort", handleAbort);
    video.addEventListener("seeked", handleSeeked);
    video.addEventListener("error", handleError);
    video.currentTime = targetTime;
  });
}

/**
 * Ensures MoveNet is ready, seeks the `<video>` element to `timestamp`, and runs
 * on-demand pose detection on that single frame.
 */
export async function detectPoseAtTimestamp<
  TVideo extends SeekableVideoElement = HTMLVideoElement,
>({
  video,
  timestamp,
  detectFrame,
  ensureModelReady,
  signal,
}: DetectPoseAtTimestampOptions<TVideo>): Promise<Keypoints | null> {
  if (signal?.aborted) return null;

  if (ensureModelReady) {
    const ready = await ensureModelReady();
    if (!ready || signal?.aborted) return null;
  }

  await seekVideoToTimestamp(video, timestamp, { signal });
  if (signal?.aborted) return null;

  return detectFrame(video);
}

/**
 * Sequentially seeks the `<video>` element across `targets` (sorted chronologically)
 * and runs MoveNet on-demand on just those selected frames.
 */
export async function detectPosesBatch<
  TVideo extends SeekableVideoElement = HTMLVideoElement,
>({
  video,
  targets,
  detectFrame,
  ensureModelReady,
  onPoseDetected,
  signal,
}: DetectPosesBatchOptions<TVideo>): Promise<DetectPosesBatchSummary> {
  const orderedTargets = [...targets].sort((a, b) => a.timestamp - b.timestamp);
  const total = orderedTargets.length;

  if (total === 0) {
    return { total: 0, detectedCount: 0, failedCount: 0, aborted: false };
  }

  if (ensureModelReady) {
    const ready = await ensureModelReady();
    if (!ready) {
      return {
        total,
        detectedCount: 0,
        failedCount: total,
        aborted: Boolean(signal?.aborted),
      };
    }
  }

  let detectedCount = 0;
  let failedCount = 0;

  for (let i = 0; i < orderedTargets.length; i++) {
    if (signal?.aborted) {
      return {
        total,
        detectedCount,
        failedCount,
        aborted: true,
      };
    }

    const target = orderedTargets[i];
    try {
      await seekVideoToTimestamp(video, target.timestamp, { signal });
      if (signal?.aborted) {
        return {
          total,
          detectedCount,
          failedCount,
          aborted: true,
        };
      }
      const keypoints = await detectFrame(video);
      if (keypoints) {
        detectedCount += 1;
      } else {
        failedCount += 1;
      }
      onPoseDetected?.(target.id, keypoints);
    } catch {
      if (signal?.aborted) {
        return {
          total,
          detectedCount,
          failedCount,
          aborted: true,
        };
      }
      failedCount += 1;
      onPoseDetected?.(target.id, null);
    }
  }

  return {
    total,
    detectedCount,
    failedCount,
    aborted: false,
  };
}
