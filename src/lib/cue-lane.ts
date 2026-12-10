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

const TORSO_CONTOUR_INDICES = [5, 6, 12, 11] as const;
const TORSO_EDGE_PAIRS: readonly [number, number][] = [
  [5, 6],
  [6, 12],
  [12, 11],
  [11, 5],
];

const JOINT_RADII: Record<number, number> = {
  5: 2.2, // Left Shoulder
  6: 2.2, // Right Shoulder
  7: 1.7, // Left Elbow
  8: 1.7, // Right Elbow
  9: 1.35, // Left Wrist
  10: 1.35, // Right Wrist
  11: 2.5, // Left Hip
  12: 2.5, // Right Hip
  13: 1.9, // Left Knee
  14: 1.9, // Right Knee
  15: 1.35, // Left Ankle
  16: 1.35, // Right Ankle
};

const LIMB_CHAINS: readonly (readonly [number, number, number])[] = [
  [11, 13, 15], // Left Leg
  [12, 14, 16], // Right Leg
  [5, 7, 9], // Left Arm
  [6, 8, 10], // Right Arm
];

const REFERENCE_TORSO_HEIGHT = 16;
const REFERENCE_SHOULDER_WIDTH = 11;
const MIN_BODY_SCALE = 0.75;
const MAX_BODY_SCALE = 1.35;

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

export interface CueSkeletonBodyLayer {
  outlinePaths: string[];
  fillPaths: string[];
}

export interface CueSkeletonProjection {
  width: number;
  height: number;
  aspectRatio: number;
  viewBox: string;
  head: CueSkeletonHead | null;
  joints: CueSkeletonJoint[];
  segments: CueSkeletonSegment[];
  bodyLayers: CueSkeletonBodyLayer[];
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

function buildCirclePath(cx: number, cy: number, r: number): string {
  const xLeft = roundViewBoxDimension(cx - r);
  const xRight = roundViewBoxDimension(cx + r);
  const y = roundViewBoxDimension(cy);
  const rad = roundViewBoxDimension(r);
  return `M${xLeft},${y} A${rad},${rad} 0 1,0 ${xRight},${y} A${rad},${rad} 0 1,0 ${xLeft},${y} Z`;
}

/**
 * Builds an SVG path for a tapered capsule connecting `(x1, y1)` of radius `r1`
 * and `(x2, y2)` of radius `r2` via exact external bitangents. When `openStart`
 * is true, omits the start cap arc and `Z` so an attached limb outlines cleanly
 * without cutting an arc across the parent joint.
 */
function buildTaperedCapsulePath(
  x1: number,
  y1: number,
  r1: number,
  x2: number,
  y2: number,
  r2: number,
  openStart = false,
): string | null {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);

  if (dist <= Math.abs(r1 - r2) + 1e-3) {
    if (openStart && r1 >= r2) return null;
    return r1 >= r2 ? buildCirclePath(x1, y1, r1) : buildCirclePath(x2, y2, r2);
  }

  const ux = dx / dist;
  const uy = dy / dist;
  const px = -uy;
  const py = ux;

  const cosAlpha = (r1 - r2) / dist;
  const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));

  const n1x = cosAlpha * ux + sinAlpha * px;
  const n1y = cosAlpha * uy + sinAlpha * py;
  const n2x = cosAlpha * ux - sinAlpha * px;
  const n2y = cosAlpha * uy - sinAlpha * py;

  const t1ax = roundViewBoxDimension(x1 + r1 * n1x);
  const t1ay = roundViewBoxDimension(y1 + r1 * n1y);
  const t1bx = roundViewBoxDimension(x2 + r2 * n1x);
  const t1by = roundViewBoxDimension(y2 + r2 * n1y);
  const t2bx = roundViewBoxDimension(x2 + r2 * n2x);
  const t2by = roundViewBoxDimension(y2 + r2 * n2y);
  const t2ax = roundViewBoxDimension(x1 + r1 * n2x);
  const t2ay = roundViewBoxDimension(y1 + r1 * n2y);

  const rad1 = roundViewBoxDimension(r1);
  const rad2 = roundViewBoxDimension(r2);
  const largeB = r1 < r2 ? 1 : 0;
  const largeA = r1 > r2 ? 1 : 0;

  const body = `M${t1ax},${t1ay} L${t1bx},${t1by} A${rad2},${rad2} 0 ${largeB},0 ${t2bx},${t2by} L${t2ax},${t2ay}`;
  return openStart
    ? body
    : `${body} A${rad1},${rad1} 0 ${largeA},0 ${t1ax},${t1ay} Z`;
}

function computeBodyScale(
  jointMap: ReadonlyMap<number, CueSkeletonJoint>,
): number {
  const lShoulder = jointMap.get(5);
  const rShoulder = jointMap.get(6);
  const lHip = jointMap.get(11);
  const rHip = jointMap.get(12);

  let torsoHeight = 0;
  if (lShoulder && rShoulder && lHip && rHip) {
    const smx = (lShoulder.cx + rShoulder.cx) * 0.5;
    const smy = (lShoulder.cy + rShoulder.cy) * 0.5;
    const hmx = (lHip.cx + rHip.cx) * 0.5;
    const hmy = (lHip.cy + rHip.cy) * 0.5;
    torsoHeight = Math.hypot(hmx - smx, hmy - smy);
  } else if (lShoulder && lHip) {
    torsoHeight = Math.hypot(lHip.cx - lShoulder.cx, lHip.cy - lShoulder.cy);
  } else if (rShoulder && rHip) {
    torsoHeight = Math.hypot(rHip.cx - rShoulder.cx, rHip.cy - rShoulder.cy);
  }

  let rawScale = 1;
  if (torsoHeight > 1) {
    rawScale = torsoHeight / REFERENCE_TORSO_HEIGHT;
  } else if (lShoulder && rShoulder) {
    const shoulderWidth = Math.hypot(
      rShoulder.cx - lShoulder.cx,
      rShoulder.cy - lShoulder.cy,
    );
    if (shoulderWidth > 1) {
      rawScale = shoulderWidth / REFERENCE_SHOULDER_WIDTH;
    }
  }

  return Math.max(MIN_BODY_SCALE, Math.min(MAX_BODY_SCALE, rawScale));
}

function buildLimbLayer(
  jointMap: ReadonlyMap<number, CueSkeletonJoint>,
  torsoAnchoredJoints: ReadonlySet<number>,
  chain: readonly [number, number, number],
  scale: number,
): CueSkeletonBodyLayer | null {
  const [rootIdx, midIdx, tipIdx] = chain;
  const root = jointMap.get(rootIdx);
  const mid = jointMap.get(midIdx);
  const tip = jointMap.get(tipIdx);

  const outlinePaths: string[] = [];
  const fillPaths: string[] = [];

  const pushSegment = (
    a: CueSkeletonJoint,
    b: CueSkeletonJoint,
    openStart: boolean,
  ) => {
    const ra = (JOINT_RADII[a.index] ?? 1.8) * scale;
    const rb = (JOINT_RADII[b.index] ?? 1.4) * scale;
    const fillPath = buildTaperedCapsulePath(a.cx, a.cy, ra, b.cx, b.cy, rb);
    if (fillPath) fillPaths.push(fillPath);

    const outlinePath = openStart
      ? buildTaperedCapsulePath(a.cx, a.cy, ra, b.cx, b.cy, rb, true)
      : fillPath;
    if (outlinePath) outlinePaths.push(outlinePath);
  };

  if (root && mid) {
    pushSegment(root, mid, torsoAnchoredJoints.has(rootIdx));
    if (tip) {
      pushSegment(mid, tip, true);
    }
  } else if (mid && tip) {
    pushSegment(mid, tip, false);
  }

  return fillPaths.length > 0 ? { outlinePaths, fillPaths } : null;
}

function buildHumanBodyLayers(
  joints: readonly CueSkeletonJoint[],
): CueSkeletonBodyLayer[] {
  if (joints.length === 0) return [];

  const jointMap = new Map<number, CueSkeletonJoint>();
  for (const joint of joints) {
    jointMap.set(joint.index, joint);
  }

  const scale = computeBodyScale(jointMap);
  const layers: CueSkeletonBodyLayer[] = [];
  const torsoAnchoredJoints = new Set<number>();

  const visibleTorso: CueSkeletonJoint[] = [];
  for (const idx of TORSO_CONTOUR_INDICES) {
    const joint = jointMap.get(idx);
    if (joint) visibleTorso.push(joint);
  }

  const torsoPaths: string[] = [];
  if (visibleTorso.length >= 3) {
    const polygonPoints = visibleTorso
      .map(
        (joint) =>
          `${roundViewBoxDimension(joint.cx)},${roundViewBoxDimension(joint.cy)}`,
      )
      .join(" L");
    torsoPaths.push(`M${polygonPoints} Z`);

    for (let i = 0; i < visibleTorso.length; i++) {
      const a = visibleTorso[i];
      const b = visibleTorso[(i + 1) % visibleTorso.length];
      torsoAnchoredJoints.add(a.index);
      torsoAnchoredJoints.add(b.index);
      const ra = (JOINT_RADII[a.index] ?? 2.2) * scale;
      const rb = (JOINT_RADII[b.index] ?? 2.2) * scale;
      const path = buildTaperedCapsulePath(a.cx, a.cy, ra, b.cx, b.cy, rb);
      if (path) torsoPaths.push(path);
    }
  } else {
    for (const [from, to] of TORSO_EDGE_PAIRS) {
      const a = jointMap.get(from);
      const b = jointMap.get(to);
      if (!a || !b) continue;
      torsoAnchoredJoints.add(from);
      torsoAnchoredJoints.add(to);
      const ra = (JOINT_RADII[from] ?? 2.2) * scale;
      const rb = (JOINT_RADII[to] ?? 2.2) * scale;
      const path = buildTaperedCapsulePath(a.cx, a.cy, ra, b.cx, b.cy, rb);
      if (path) torsoPaths.push(path);
    }
  }

  if (torsoPaths.length > 0) {
    layers.push({ outlinePaths: torsoPaths, fillPaths: torsoPaths });
  }

  for (const chain of LIMB_CHAINS) {
    const layer = buildLimbLayer(jointMap, torsoAnchoredJoints, chain, scale);
    if (layer) layers.push(layer);
  }

  return layers;
}

/**
 * Projects normalized `[y, x, score]` MoveNet keypoints into an aspect-correct
 * SVG coordinate space matching `aspectRatio` (defaulting to `4:3`) using
 * `0.5` confidence thresholding without extra horizontal mirroring. Nose (`0`)
 * is projected separately as `head`, eyes/ears (`1..4`) and facial edges are
 * omitted, body joints/segments (`5..16`) follow `SKELETON_EDGES`, and
 * `bodyLayers` orders torso, legs, and arms so overlapping hands and limbs stay
 * outlined over the body.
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
    bodyLayers: buildHumanBodyLayers(joints),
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
