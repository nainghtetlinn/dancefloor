import {
  getMirroredKeypointIndex,
  KEYPOINT_NAMES,
} from "@/lib/skeleton-topology";
import type { Keypoints } from "@/stores/useMoveNetStore";

export interface RecordedFrame {
  audioTimestamp: number;
  keypoints: Keypoints;
}

export interface KeyPose {
  frameIndex: number;
  audioTimestamp: number;
  keypoints: Keypoints;
}

export interface VideoKeyPose {
  timestamp: number;
  keypoints: Keypoints;
}

export const CHOREOGRAPHY_VERSION = 1 as const;
export const CHOREOGRAPHY_V2_VERSION = 2 as const;
export const KEY_POSE_LEAD_IN_SEC = 2.5;
export const KEY_POSE_EXIT_SEC = 0.35;

export interface ChoreographyExport {
  version: typeof CHOREOGRAPHY_VERSION;
  frames: RecordedFrame[];
  keyPoses: KeyPose[];
}

export interface ChoreographyExportV2 {
  version: typeof CHOREOGRAPHY_V2_VERSION;
  keyPoses: VideoKeyPose[];
}

export type TimedKeyPose = KeyPose | VideoKeyPose;

export interface KeyPoseCue {
  pose: TimedKeyPose;
  index: number;
  /** Remaining seconds until pose timestamp (> 0 during lead-in, <= 0 during exit). */
  timeRemaining: number;
  /** Normalized progress from 0 (spawn at right edge) to 1 (target hit-zone). */
  progress: number;
  /** Normalized exit progress from 0 (at hit-zone) to 1 (fully faded). */
  exitProgress: number;
}

/**
 * Extracts the timestamp in seconds from either a v2 `VideoKeyPose` or v1 `KeyPose`.
 */
export function getKeyPoseTimestamp(
  pose: { timestamp: number } | { audioTimestamp: number },
): number {
  return "timestamp" in pose ? pose.timestamp : pose.audioTimestamp;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/**
 * Converts a frame's keypoints into threshold-filtered `[y, x, 0 | 1]` points.
 */
export function thresholdKeypoints(
  keypoints: Keypoints,
  threshold: number,
): Keypoints {
  return keypoints.map(([y, x, score]) => [
    y,
    x,
    score >= threshold ? 1 : 0,
  ]) as Keypoints;
}

/**
 * Computes a virtual interpolated pose at `time` from discrete recorded keyframes.
 * Keypoints are linearly interpolated in `[y, x]` only when both surrounding frames
 * meet `threshold`, preventing limb snapping across occluded joints.
 */
export function interpolateFrameAtTime(
  frames: readonly RecordedFrame[],
  time: number,
  threshold: number,
): Keypoints | null {
  if (frames.length === 0) return null;
  if (frames.length === 1 || time <= frames[0].audioTimestamp) {
    return thresholdKeypoints(frames[0].keypoints, threshold);
  }

  const lastIdx = frames.length - 1;
  if (time >= frames[lastIdx].audioTimestamp) {
    return thresholdKeypoints(frames[lastIdx].keypoints, threshold);
  }

  let low = 0;
  let high = lastIdx;
  let idx = 0;

  while (low <= high) {
    const mid = (low + high) >> 1;
    if (frames[mid].audioTimestamp <= time) {
      idx = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  const f0 = frames[idx];
  const f1 = frames[Math.min(lastIdx, idx + 1)];
  const span = f1.audioTimestamp - f0.audioTimestamp;

  if (span <= 0) {
    return thresholdKeypoints(f0.keypoints, threshold);
  }

  const alpha = clamp01((time - f0.audioTimestamp) / span);
  const kp0 = f0.keypoints;
  const kp1 = f1.keypoints;
  const len = Math.min(kp0.length, kp1.length);
  const result: Keypoints = new Array(len);

  for (let i = 0; i < len; i++) {
    const p0 = kp0[i];
    const p1 = kp1[i];
    const isVisible = p0[2] >= threshold && p1[2] >= threshold;
    if (isVisible) {
      result[i] = [
        p0[0] + (p1[0] - p0[0]) * alpha,
        p0[1] + (p1[1] - p0[1]) * alpha,
        1,
      ];
    } else {
      result[i] = [p0[0], p0[1], 0];
    }
  }

  return result;
}

/**
 * Returns upcoming key poses within `[currentTime, currentTime + leadInSec]`
 * (plus recently hit poses within `exitSec` after their timestamp)
 * ordered chronologically so earlier poses sit closer to the hit-zone.
 */
export function getActiveKeyPoseCues(
  keyPoses: readonly TimedKeyPose[],
  currentTime: number,
  leadInSec: number = KEY_POSE_LEAD_IN_SEC,
  exitSec: number = 0,
): KeyPoseCue[] {
  const cues: KeyPoseCue[] = [];
  for (let i = 0; i < keyPoses.length; i++) {
    const pose = keyPoses[i];
    const timeRemaining = getKeyPoseTimestamp(pose) - currentTime;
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
  return cues;
}

/**
 * Binarizes confidence scores to `0 | 1` and bakes horizontal mirroring
 * (`x -> 1 - x` plus `Left` ↔ `Right` index swap) into canonical screen
 * coordinates before uploading choreography JSON.
 */
function normalizeKeypointsForExport(
  keypoints: Keypoints,
  threshold: number,
  mirrorCamera: boolean,
): Keypoints {
  return keypoints.map((_, index) => {
    const srcIdx = mirrorCamera ? getMirroredKeypointIndex(index) : index;
    const [y, x, score] = keypoints[srcIdx] ?? keypoints[index];
    return [
      clamp01(y),
      clamp01(mirrorCamera ? 1 - x : x),
      score >= threshold ? 1 : 0,
    ];
  }) as Keypoints;
}

/**
 * Builds the canonical upload payload containing binarized (`0 | 1`) and
 * orientation-normalized `frames` and `keyPoses`.
 */
export function prepareChoreographyExport(
  frames: readonly RecordedFrame[],
  keyPoses: readonly KeyPose[],
  options: { threshold: number; mirrorCamera: boolean },
): ChoreographyExport {
  const { threshold, mirrorCamera } = options;

  const normalizedFrames: RecordedFrame[] = frames.map((frame) => ({
    audioTimestamp: frame.audioTimestamp,
    keypoints: normalizeKeypointsForExport(
      frame.keypoints,
      threshold,
      mirrorCamera,
    ),
  }));

  const normalizedKeyPoses: KeyPose[] = [...keyPoses]
    .sort((a, b) => a.audioTimestamp - b.audioTimestamp)
    .map((kp) => {
      const sourceFrame = frames[kp.frameIndex];
      const sourceKeypoints = sourceFrame?.keypoints ?? kp.keypoints;
      const sourceTimestamp = sourceFrame?.audioTimestamp ?? kp.audioTimestamp;
      return {
        frameIndex: kp.frameIndex,
        audioTimestamp: sourceTimestamp,
        keypoints: normalizeKeypointsForExport(
          sourceKeypoints,
          threshold,
          mirrorCamera,
        ),
      };
    });

  return {
    version: CHOREOGRAPHY_VERSION,
    frames: normalizedFrames,
    keyPoses: normalizedKeyPoses,
  };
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
      keypoints: normalizeKeypointsForExport(pose.keypoints, threshold, false),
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

function assertChoreographyRecord(input: unknown): Record<string, unknown> {
  if (typeof input !== "object" || input === null) {
    throw new Error("Invalid choreography payload: expected an object");
  }
  return input as Record<string, unknown>;
}

function parseTimedPoseItem(
  item: unknown,
  index: number,
  label: "frame" | "keyPose",
  timestampField: "audioTimestamp" | "timestamp" = "audioTimestamp",
): {
  timestamp: number;
  keypoints: Keypoints;
  raw: Record<string, unknown>;
} {
  if (typeof item !== "object" || item === null) {
    throw new Error(`Invalid choreography ${label} at index ${index}`);
  }
  const raw = item as Record<string, unknown>;
  const timestamp = raw[timestampField];
  if (!isFiniteNonNegative(timestamp)) {
    throw new Error(`Invalid ${label} ${timestampField} at index ${index}`);
  }
  if (!isValidKeypoints(raw.keypoints)) {
    throw new Error(`Invalid ${label} keypoints at index ${index}`);
  }
  return {
    timestamp,
    keypoints: raw.keypoints,
    raw,
  };
}

/**
 * Validates and parses an unknown JSON value into a v1 `ChoreographyExport`.
 * Throws an `Error` if the payload is malformed or has an unsupported version.
 */
export function parseChoreographyExport(input: unknown): ChoreographyExport {
  const record = assertChoreographyRecord(input);
  if (record.version !== CHOREOGRAPHY_VERSION) {
    throw new Error(
      `Unsupported choreography version: ${String(record.version)}`,
    );
  }

  if (!Array.isArray(record.frames)) {
    throw new Error("Invalid choreography payload: frames must be an array");
  }
  if (!Array.isArray(record.keyPoses)) {
    throw new Error("Invalid choreography payload: keyPoses must be an array");
  }

  const frames: RecordedFrame[] = record.frames.map((item, index) => {
    const { timestamp, keypoints } = parseTimedPoseItem(item, index, "frame");
    return { audioTimestamp: timestamp, keypoints };
  });

  const keyPoses: KeyPose[] = record.keyPoses.map((item, index) => {
    const { timestamp, keypoints, raw } = parseTimedPoseItem(
      item,
      index,
      "keyPose",
    );
    if (
      !isFiniteNonNegative(raw.frameIndex) ||
      !Number.isInteger(raw.frameIndex)
    ) {
      throw new Error(`Invalid keyPose frameIndex at index ${index}`);
    }
    return {
      frameIndex: raw.frameIndex,
      audioTimestamp: timestamp,
      keypoints,
    };
  });

  return {
    version: CHOREOGRAPHY_VERSION,
    frames,
    keyPoses,
  };
}

/**
 * Validates and parses an unknown JSON value into a v2 `ChoreographyExportV2`
 * (`keyPoses`-only without `frames[]`).
 */
export function parseChoreographyExportV2(
  input: unknown,
): ChoreographyExportV2 {
  const record = assertChoreographyRecord(input);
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
    const { timestamp, keypoints } = parseTimedPoseItem(
      item,
      index,
      "keyPose",
      "timestamp",
    );
    return { timestamp, keypoints };
  });

  return {
    version: CHOREOGRAPHY_V2_VERSION,
    keyPoses,
  };
}

/**
 * Validates and parses either a v1 or v2 choreography export payload.
 */
export function parseAnyChoreographyExport(
  input: unknown,
): ChoreographyExport | ChoreographyExportV2 {
  const version = assertChoreographyRecord(input).version;
  if (version === CHOREOGRAPHY_V2_VERSION) {
    return parseChoreographyExportV2(input);
  }
  if (version === CHOREOGRAPHY_VERSION) {
    return parseChoreographyExport(input);
  }
  throw new Error(`Unsupported choreography version: ${String(version)}`);
}

function isPositiveFinite(value: number | null): value is number {
  return value !== null && Number.isFinite(value) && value > 0;
}

/**
 * Resolves the effective Track Duration given the choreography's final frame
 * timestamp and the decoded audio duration.
 *
 * - Returns `choreographyEndTime` when it is positive and shorter than the audio.
 * - Clamps to `decodedAudioDuration` when choreography end time equals or exceeds it.
 * - Falls back to `decodedAudioDuration` when choreography end time is `null` or ≤ 0.
 */
export function resolveTrackDuration(
  choreographyEndTime: number | null,
  decodedAudioDuration: number,
): number {
  const safeAudioDuration = isPositiveFinite(decodedAudioDuration)
    ? decodedAudioDuration
    : 0;
  if (!isPositiveFinite(choreographyEndTime)) {
    return safeAudioDuration;
  }
  if (choreographyEndTime >= safeAudioDuration) {
    return safeAudioDuration;
  }
  return choreographyEndTime;
}

/**
 * Resolves the positive Track Duration (in seconds) to persist when publishing a Track.
 *
 * - Uses `getChoreographyEndTime(frames)` clamped to `audioDuration` when `audioDuration > 0`.
 * - Falls back to `audioDuration` when choreography end time is missing or non-positive.
 * - When `audioDuration` is missing or non-positive, falls back to the positive
 *   choreography end time, or `1` second so `/api/tracks` positive validation holds.
 */
export function resolvePublishTrackDuration(
  frames: readonly Pick<RecordedFrame, "audioTimestamp">[],
  audioDuration: number,
): number {
  const choreographyEndTime = getChoreographyEndTime(frames);
  if (isPositiveFinite(audioDuration)) {
    return resolveTrackDuration(choreographyEndTime, audioDuration);
  }
  if (isPositiveFinite(choreographyEndTime)) {
    return choreographyEndTime;
  }
  return 1;
}

export interface PlaybackTickResult {
  finished: boolean;
  time: number;
}

/**
 * Returns the timestamp of the final recorded frame, or `null` when no frames exist.
 */
export function getChoreographyEndTime(
  frames: readonly Pick<RecordedFrame, "audioTimestamp">[],
): number | null {
  if (frames.length === 0) return null;
  return frames[frames.length - 1].audioTimestamp;
}

/**
 * Evaluates a playback frame tick against the choreography end time, clamping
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
