import type { Keypoints } from "@/stores/useMoveNetStore";

export interface PoseDetectionGateTriggerOptions {
  sampleTime: number;
  videoTime: number;
  minIntervalMs?: number;
  nowMs?: number;
  detect: () => Promise<Keypoints | null>;
  isActive?: () => boolean;
  onResult: (keypoints: Keypoints | null) => void;
}

export interface PoseDetectionGate {
  trigger: (options: PoseDetectionGateTriggerOptions) => boolean;
  halt: () => void;
  getPendingSampleTime: () => number | null;
}

/**
 * Coordinates single-flight burst pose detection across video frames and invalidates
 * any in-flight detection immediately when playback pauses, completes, scrubs, or restarts.
 */
export function createPoseDetectionGate(): PoseDetectionGate {
  let isDetecting = false;
  let generation = 0;
  let lastVideoTime = -1;
  let lastTriggerAtMs = Number.NEGATIVE_INFINITY;
  let pendingSampleTime: number | null = null;

  return {
    trigger({
      sampleTime,
      videoTime,
      minIntervalMs = 0,
      nowMs = typeof performance !== "undefined"
        ? performance.now()
        : Date.now(),
      detect,
      isActive,
      onResult,
    }) {
      if (isDetecting || videoTime === lastVideoTime) {
        return false;
      }
      if (minIntervalMs > 0 && nowMs - lastTriggerAtMs < minIntervalMs) {
        return false;
      }

      isDetecting = true;
      pendingSampleTime = sampleTime;
      lastVideoTime = videoTime;
      lastTriggerAtMs = nowMs;
      const activeGeneration = generation;

      void detect()
        .then((keypoints) => {
          if (generation !== activeGeneration) return;
          if (isActive && !isActive()) return;
          onResult(keypoints);
        })
        .catch(() => {})
        .finally(() => {
          isDetecting = false;
          if (generation === activeGeneration) {
            pendingSampleTime = null;
          }
        });

      return true;
    },
    halt() {
      generation += 1;
      lastVideoTime = -1;
      lastTriggerAtMs = Number.NEGATIVE_INFINITY;
      pendingSampleTime = null;
    },
    getPendingSampleTime() {
      return isDetecting ? pendingSampleTime : null;
    },
  };
}
