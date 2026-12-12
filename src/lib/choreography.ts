import { KEYPOINT_NAMES } from "@/lib/skeleton-topology";
import type { Keypoints } from "@/stores/useMoveNetStore";

export interface VideoKeyPose {
  timestamp: number;
  keypoints: Keypoints;
}

export const CHOREOGRAPHY_V2_VERSION = 2 as const;
export const KEY_POSE_LEAD_IN_SEC = 2.5;
export const KEY_POSE_EXIT_SEC = 0.35;

export interface ChoreographyExportV2 {
  version: typeof CHOREOGRAPHY_V2_VERSION;
  keyPoses: VideoKeyPose[];
}

export interface KeyPoseCue {
  pose: VideoKeyPose;
  index: number;
  /** Remaining seconds until pose timestamp (> 0 during lead-in, <= 0 during exit). */
  timeRemaining: number;
  /** Normalized progress from 0 (spawn at right edge) to 1 (target hit-zone). */
  progress: number;
  /** Normalized exit progress from 0 (at hit-zone) to 1 (fully faded). */
  exitProgress: number;
}

export interface PlaybackTickResult {
  finished: boolean;
  time: number;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

const EMPTY_ACTIVE_CUES: KeyPoseCue[] = [];
const sortedKeyPosesCache = new WeakMap<readonly VideoKeyPose[], boolean>();

function isKeyPosesSorted(keyPoses: readonly VideoKeyPose[]): boolean {
  const cached = sortedKeyPosesCache.get(keyPoses);
  if (cached !== undefined) return cached;

  let sorted = true;
  for (let i = 1; i < keyPoses.length; i++) {
    if (keyPoses[i].timestamp < keyPoses[i - 1].timestamp) {
      sorted = false;
      break;
    }
  }
  sortedKeyPosesCache.set(keyPoses, sorted);
  return sorted;
}

function findFirstPoseAfter(
  keyPoses: readonly VideoKeyPose[],
  minTimestamp: number,
): number {
  let lo = 0;
  let hi = keyPoses.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (keyPoses[mid].timestamp <= minTimestamp) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo;
}

/**
 * Returns upcoming key poses within `[currentTime, currentTime + leadInSec]`
 * (plus recently hit poses within `exitSec` after their timestamp)
 * ordered chronologically so earlier poses sit closer to the hit-zone.
 */
export function getActiveKeyPoseCues(
  keyPoses: readonly VideoKeyPose[],
  currentTime: number,
  leadInSec: number = KEY_POSE_LEAD_IN_SEC,
  exitSec: number = 0,
): KeyPoseCue[] {
  if (keyPoses.length === 0 || !Number.isFinite(currentTime)) {
    return EMPTY_ACTIVE_CUES;
  }

  const cues: KeyPoseCue[] = [];
  const sorted = isKeyPosesSorted(keyPoses);
  const minTimestamp = exitSec > 0 ? currentTime - exitSec : currentTime;
  const maxTimestamp = currentTime + leadInSec;
  const startIndex = sorted ? findFirstPoseAfter(keyPoses, minTimestamp) : 0;

  for (let i = startIndex; i < keyPoses.length; i++) {
    const pose = keyPoses[i];
    if (sorted && pose.timestamp > maxTimestamp) {
      break;
    }

    const timeRemaining = pose.timestamp - currentTime;
    if (timeRemaining > 0 && timeRemaining <= leadInSec) {
      cues.push({
        pose,
        index: i,
        timeRemaining,
        progress: clamp01(1 - timeRemaining / leadInSec),
        exitProgress: 0,
      });
    } else if (exitSec > 0 && timeRemaining <= 0 && timeRemaining > -exitSec) {
      cues.push({
        pose,
        index: i,
        timeRemaining,
        progress: 1,
        exitProgress: clamp01(-timeRemaining / exitSec),
      });
    }
  }

  return cues.length === 0 ? EMPTY_ACTIVE_CUES : cues;
}

/**
 * Clamps normalized `[y, x]` coordinates and binarizes confidence scores to `0 | 1`
 * in canonical unmirrored video coordinates.
 */
function binarizeKeypointsForExport(
  keypoints: Keypoints,
  threshold: number,
): Keypoints {
  return keypoints.map(([y, x, score]) => [
    clamp01(y),
    clamp01(x),
    score >= threshold ? 1 : 0,
  ]) as Keypoints;
}

/**
 * Builds the canonical v2 upload payload carrying sorted, binarized (`0 | 1`)
 * `keyPoses` in unmirrored video coordinates without continuous `frames[]`.
 */
export function prepareChoreographyExportV2(
  keyPoses: readonly VideoKeyPose[],
  options: { threshold: number },
): ChoreographyExportV2 {
  const { threshold } = options;

  const normalizedKeyPoses: VideoKeyPose[] = [...keyPoses]
    .sort((a, b) => a.timestamp - b.timestamp)
    .map((pose) => ({
      timestamp: pose.timestamp,
      keypoints: binarizeKeypointsForExport(pose.keypoints, threshold),
    }));

  return {
    version: CHOREOGRAPHY_V2_VERSION,
    keyPoses: normalizedKeyPoses,
  };
}

function isFiniteNonNegative(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isValidKeypoints(value: unknown): value is Keypoints {
  if (!Array.isArray(value) || value.length !== KEYPOINT_NAMES.length) {
    return false;
  }
  return value.every(
    (point) =>
      Array.isArray(point) &&
      point.length >= 3 &&
      typeof point[0] === "number" &&
      Number.isFinite(point[0]) &&
      typeof point[1] === "number" &&
      Number.isFinite(point[1]) &&
      typeof point[2] === "number" &&
      Number.isFinite(point[2]),
  );
}

/**
 * Validates and parses an unknown JSON value into a v2 `ChoreographyExportV2`
 * (`keyPoses`-only without `frames[]`).
 */
export function parseChoreographyExportV2(
  input: unknown,
): ChoreographyExportV2 {
  if (typeof input !== "object" || input === null) {
    throw new Error("Invalid choreography payload: expected an object");
  }
  const record = input as Record<string, unknown>;
  if (record.version !== CHOREOGRAPHY_V2_VERSION) {
    throw new Error(
      `Unsupported choreography version: ${String(record.version)}`,
    );
  }
  if ("frames" in record && record.frames !== undefined) {
    throw new Error(
      "Invalid choreography payload: v2 payloads must not include frames",
    );
  }
  if (!Array.isArray(record.keyPoses)) {
    throw new Error("Invalid choreography payload: keyPoses must be an array");
  }

  const keyPoses: VideoKeyPose[] = record.keyPoses.map((item, index) => {
    if (typeof item !== "object" || item === null) {
      throw new Error(`Invalid choreography keyPose at index ${index}`);
    }
    const raw = item as Record<string, unknown>;
    if (!isFiniteNonNegative(raw.timestamp)) {
      throw new Error(`Invalid keyPose timestamp at index ${index}`);
    }
    if (!isValidKeypoints(raw.keypoints)) {
      throw new Error(`Invalid keyPose keypoints at index ${index}`);
    }
    return {
      timestamp: raw.timestamp,
      keypoints: raw.keypoints,
    };
  });

  return {
    version: CHOREOGRAPHY_V2_VERSION,
    keyPoses,
  };
}

/**
 * Evaluates a playback frame tick against the Track end time, clamping
 * and signaling completion once playback reaches or passes `endTime`.
 */
export function resolvePlaybackTick(
  currentTime: number,
  endTime: number | null,
): PlaybackTickResult {
  if (endTime !== null && currentTime >= endTime) {
    return { finished: true, time: endTime };
  }
  return { finished: false, time: currentTime };
}
