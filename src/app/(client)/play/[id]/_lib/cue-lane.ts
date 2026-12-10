import {
  KEY_POSE_EXIT_SEC,
  KEY_POSE_LEAD_IN_SEC,
  type KeyPoseCue,
} from "@/lib/choreography";
import { SKELETON_EDGES } from "@/lib/skeleton-topology";
import type { Keypoints } from "@/stores/useMoveNetStore";

export const CUE_SVG_WIDTH = 80;
export const CUE_SVG_HEIGHT = 60;
export const DEFAULT_CUE_ASPECT_RATIO = CUE_SVG_WIDTH / CUE_SVG_HEIGHT;
export const CUE_POSE_THRESHOLD = 0.5;
const NOSE_KEYPOINT_INDEX = 0;
const FIRST_BODY_KEYPOINT_INDEX = 5;

export const CUE_TOTAL_DURATION_SEC = KEY_POSE_LEAD_IN_SEC + KEY_POSE_EXIT_SEC;
export const CUE_TOTAL_DURATION_MS = CUE_TOTAL_DURATION_SEC * 1000;
export const CUE_ARRIVAL_OFFSET = KEY_POSE_LEAD_IN_SEC / CUE_TOTAL_DURATION_SEC;
export const CUE_ENTER_END_OFFSET = 0.22 * CUE_ARRIVAL_OFFSET;
export const CUE_DRIFT_THRESHOLD_MS = 32;

export interface CueSkeletonHead {
  cx: number;
  cy: number;
}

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
  width: number;
  height: number;
  aspectRatio: number;
  viewBox: string;
  head: CueSkeletonHead | null;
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

function roundViewBoxDimension(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Projects normalized `[y, x, score]` MoveNet keypoints into an aspect-correct
 * SVG coordinate space matching `aspectRatio` (defaulting to `4:3`) using
 * `0.5` confidence thresholding without extra horizontal mirroring. Nose (`0`)
 * is projected separately as `head`, eyes/ears (`1..4`) and facial edges are
 * omitted, and body joints/segments (`5..16`) follow `SKELETON_EDGES`.
 */
export function projectCueSkeleton(
  keypoints: Keypoints,
  aspectRatio: number = DEFAULT_CUE_ASPECT_RATIO,
): CueSkeletonProjection {
  const safeAspect =
    Number.isFinite(aspectRatio) && aspectRatio > 0
      ? aspectRatio
      : DEFAULT_CUE_ASPECT_RATIO;
  const height = CUE_SVG_HEIGHT;
  const width = roundViewBoxDimension(height * safeAspect);

  const nose = keypoints[NOSE_KEYPOINT_INDEX];
  const head: CueSkeletonHead | null = isVisibleKeypoint(nose)
    ? {
        cx: nose[1] * width,
        cy: nose[0] * height,
      }
    : null;

  const joints: CueSkeletonJoint[] = [];
  for (let i = FIRST_BODY_KEYPOINT_INDEX; i < keypoints.length; i++) {
    const point = keypoints[i];
    if (isVisibleKeypoint(point)) {
      joints.push({
        index: i,
        cx: point[1] * width,
        cy: point[0] * height,
      });
    }
  }

  const segments: CueSkeletonSegment[] = [];
  for (let i = 0; i < SKELETON_EDGES.length; i++) {
    const [from, to] = SKELETON_EDGES[i];
    if (from < FIRST_BODY_KEYPOINT_INDEX || to < FIRST_BODY_KEYPOINT_INDEX) {
      continue;
    }
    const kp1 = keypoints[from];
    const kp2 = keypoints[to];
    if (isVisibleKeypoint(kp1) && isVisibleKeypoint(kp2)) {
      segments.push({
        from,
        to,
        x1: kp1[1] * width,
        y1: kp1[0] * height,
        x2: kp2[1] * width,
        y2: kp2[0] * height,
      });
    }
  }

  return {
    width,
    height,
    aspectRatio: safeAspect,
    viewBox: `0 0 ${width} ${height}`,
    head,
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

/**
 * Returns `true` when any Key Pose Cue present in `prevCues` with `timeRemaining > 0`
 * crosses into `timeRemaining <= 0` in `nextCues`.
 */
export function hasCueArrivalCrossing(
  prevCues: readonly Pick<KeyPoseCue, "index" | "timeRemaining">[],
  nextCues: readonly Pick<KeyPoseCue, "index" | "timeRemaining">[],
): boolean {
  if (prevCues.length === 0 || nextCues.length === 0) return false;
  for (let i = 0; i < nextCues.length; i++) {
    const next = nextCues[i];
    if (next.timeRemaining > 0) continue;
    for (let j = 0; j < prevCues.length; j++) {
      if (prevCues[j].index === next.index && prevCues[j].timeRemaining > 0) {
        return true;
      }
    }
  }
  return false;
}

const CUE_FULL_MOTION_KEYFRAMES: Keyframe[] = [
  {
    opacity: 0,
    transform: "translate3d(0, 8px, 0) scale(0.8)",
    offset: 0,
    easing: "cubic-bezier(0.22, 1, 0.36, 1)",
  },
  {
    opacity: 1,
    transform: "translate3d(0, 0, 0) scale(1)",
    offset: CUE_ENTER_END_OFFSET,
  },
  {
    opacity: 1,
    transform: "translate3d(0, 0, 0) scale(1)",
    offset: CUE_ARRIVAL_OFFSET,
    easing: "cubic-bezier(0.22, 1, 0.36, 1)",
  },
  {
    opacity: 0,
    transform: "translate3d(0, 0, 0) scale(1.32)",
    offset: 1,
  },
];

const CUE_REDUCED_MOTION_KEYFRAMES: Keyframe[] = [
  { opacity: 0, offset: 0 },
  { opacity: 1, offset: CUE_ENTER_END_OFFSET },
  { opacity: 1, offset: CUE_ARRIVAL_OFFSET },
  { opacity: 0, offset: 1 },
];

/**
 * Selects WAAPI enter/exit keyframes for a Key Pose Cue, preserving opacity
 * fade-in/out under `prefers-reduced-motion: reduce` while suppressing
 * decorative `8px` vertical drop-in and `0.8 -> 1.0 -> 1.32` scaling.
 */
export function selectCueMotionKeyframes(
  prefersReducedMotion: boolean,
): Keyframe[] {
  return prefersReducedMotion
    ? CUE_REDUCED_MOTION_KEYFRAMES
    : CUE_FULL_MOTION_KEYFRAMES;
}
