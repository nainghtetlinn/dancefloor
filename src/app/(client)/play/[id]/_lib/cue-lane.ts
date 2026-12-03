import {
  KEY_POSE_EXIT_SEC,
  KEY_POSE_LEAD_IN_SEC,
  type KeyPoseCue,
} from "@/lib/choreography";
import { SKELETON_EDGES } from "@/lib/skeleton-topology";
import type { Keypoints } from "@/stores/useMoveNetStore";

export const CUE_SVG_WIDTH = 80;
export const CUE_SVG_HEIGHT = 60;
export const CUE_POSE_THRESHOLD = 0.5;

export const CUE_TOTAL_DURATION_SEC = KEY_POSE_LEAD_IN_SEC + KEY_POSE_EXIT_SEC;
export const CUE_TOTAL_DURATION_MS = CUE_TOTAL_DURATION_SEC * 1000;
export const CUE_ARRIVAL_OFFSET = KEY_POSE_LEAD_IN_SEC / CUE_TOTAL_DURATION_SEC;
export const CUE_DRIFT_THRESHOLD_MS = 32;

export interface CueSkeletonJoint {
  index: number;
  cx: number;
  cy: number;
}

export interface CueSkeletonSegment {
  from: number;
  to: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface CueSkeletonProjection {
  viewBox: string;
  joints: CueSkeletonJoint[];
  segments: CueSkeletonSegment[];
}

function isVisibleKeypoint(
  point: Keypoints[number] | undefined,
): point is [number, number, number] {
  return (
    point !== undefined &&
    Number.isFinite(point[0]) &&
    Number.isFinite(point[1]) &&
    Number.isFinite(point[2]) &&
    point[2] >= CUE_POSE_THRESHOLD
  );
}

/**
 * Compares two active Key Pose Cue lists by index sequence so React state
 * updates only when cues enter or exit the active lead-in/exit window.
 */
export function haveSameActiveCueIndices(
  a: readonly Pick<KeyPoseCue, "index">[],
  b: readonly Pick<KeyPoseCue, "index">[],
): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].index !== b[i].index) {
      return false;
    }
  }
  return true;
}

/**
 * Projects normalized `[y, x, score]` MoveNet keypoints into a `4:3` SVG
 * coordinate space using `SKELETON_EDGES` and `0.5` confidence thresholding
 * without extra horizontal mirroring.
 */
export function projectCueSkeleton(
  keypoints: Keypoints,
): CueSkeletonProjection {
  const joints: CueSkeletonJoint[] = [];
  for (let i = 0; i < keypoints.length; i++) {
    const point = keypoints[i];
    if (isVisibleKeypoint(point)) {
      joints.push({
        index: i,
        cx: point[1] * CUE_SVG_WIDTH,
        cy: point[0] * CUE_SVG_HEIGHT,
      });
    }
  }

  const segments: CueSkeletonSegment[] = [];
  for (let i = 0; i < SKELETON_EDGES.length; i++) {
    const [from, to] = SKELETON_EDGES[i];
    const kp1 = keypoints[from];
    const kp2 = keypoints[to];
    if (isVisibleKeypoint(kp1) && isVisibleKeypoint(kp2)) {
      segments.push({
        from,
        to,
        x1: kp1[1] * CUE_SVG_WIDTH,
        y1: kp1[0] * CUE_SVG_HEIGHT,
        x2: kp2[1] * CUE_SVG_WIDTH,
        y2: kp2[0] * CUE_SVG_HEIGHT,
      });
    }
  }

  return {
    viewBox: `0 0 ${CUE_SVG_WIDTH} ${CUE_SVG_HEIGHT}`,
    joints,
    segments,
  };
}

export interface CueAnimationOffsetInput {
  playbackTimeSec: number;
  poseAudioTimestampSec: number;
}

/**
 * Computes the WAAPI `currentTime` offset (in milliseconds) for a Key Pose Cue
 * relative to the start of its `[t - 2.5s, t + 0.35s]` window.
 */
export function computeCueAnimationOffsetMs({
  playbackTimeSec,
  poseAudioTimestampSec,
}: CueAnimationOffsetInput): number {
  const elapsedMs =
    (playbackTimeSec - (poseAudioTimestampSec - KEY_POSE_LEAD_IN_SEC)) * 1000;
  if (!Number.isFinite(elapsedMs)) return 0;
  return Math.max(0, Math.min(CUE_TOTAL_DURATION_MS, elapsedMs));
}

export interface CueDriftInput {
  animationCurrentTimeMs: number | null | undefined;
  expectedOffsetMs: number;
}

/**
 * Returns `true` when an active WAAPI animation's `currentTime` has drifted
 * from the audio-clock expected offset by more than `32ms`.
 */
export function shouldResyncCueDrift({
  animationCurrentTimeMs,
  expectedOffsetMs,
}: CueDriftInput): boolean {
  if (
    animationCurrentTimeMs === null ||
    animationCurrentTimeMs === undefined ||
    !Number.isFinite(animationCurrentTimeMs) ||
    !Number.isFinite(expectedOffsetMs)
  ) {
    return false;
  }
  return (
    Math.abs(animationCurrentTimeMs - expectedOffsetMs) > CUE_DRIFT_THRESHOLD_MS
  );
}
