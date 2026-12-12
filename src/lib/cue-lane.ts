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
  5: 1.4, // Left Shoulder
  6: 1.4, // Right Shoulder
  7: 1.1, // Left Elbow
  8: 1.1, // Right Elbow
  9: 0.82, // Left Wrist
  10: 0.82, // Right Wrist
  11: 1.65, // Left Hip
  12: 1.65, // Right Hip
  13: 1.2, // Left Knee
  14: 1.2, // Right Knee
  15: 0.85, // Left Ankle
  16: 0.85, // Right Ankle
};

const LEG_CHAINS: readonly (readonly [number, number, number])[] = [
  [11, 13, 15], // Left Leg
  [12, 14, 16], // Right Leg
];

const ARM_CHAINS: readonly (readonly [number, number, number])[] = [
  [5, 7, 9], // Left Arm
  [6, 8, 10], // Right Arm
];

const REFERENCE_TORSO_HEIGHT = 16;
const REFERENCE_SHOULDER_WIDTH = 11;
const MIN_BODY_SCALE = 0.75;
const MAX_BODY_SCALE = 1.3;
const TORSO_EXPAND_BASE_WIDTH = 2.6;
const WAIST_TAPER_RATIO = 0.16;
const BASE_HEAD_RADIUS = 3.2;
const MIN_HEAD_RADIUS = 2.6;
const MAX_HEAD_RADIUS = 3.9;

export const CUE_TOTAL_DURATION_SEC = KEY_POSE_LEAD_IN_SEC + KEY_POSE_EXIT_SEC;
export const CUE_TOTAL_DURATION_MS = CUE_TOTAL_DURATION_SEC * 1000;
export const CUE_ARRIVAL_OFFSET = KEY_POSE_LEAD_IN_SEC / CUE_TOTAL_DURATION_SEC;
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

export interface CueSkeletonPath {
  d: string;
  expandWidth?: number;
}

export interface CueSkeletonBodyLayer {
  outlinePaths: CueSkeletonPath[];
  fillPaths: CueSkeletonPath[];
}

export interface CueSkeletonProjection {
  width: number;
  height: number;
  aspectRatio: number;
  viewBox: string;
  head: CueSkeletonHead | null;
  headRadius: number;
  joints: CueSkeletonJoint[];
  segments: CueSkeletonSegment[];
  bodyLayers: CueSkeletonBodyLayer[];
}

function isVisibleKeypoint(
  point: Keypoints[number] | undefined,
  threshold: number = CUE_POSE_THRESHOLD,
): point is [number, number, number] {
  return (
    point !== undefined &&
    Number.isFinite(point[0]) &&
    Number.isFinite(point[1]) &&
    Number.isFinite(point[2]) &&
    point[2] >= threshold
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

export function roundViewBoxDimension(value: number): number {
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

export interface HumanBodyLayerOptions {
  maxScale?: number;
  maxHeadRadius?: number;
}

function computeBodyScale(
  jointMap: ReadonlyMap<number, CueSkeletonJoint>,
  maxScale: number = MAX_BODY_SCALE,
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

  return Math.max(MIN_BODY_SCALE, Math.min(maxScale, rawScale));
}

function buildCurvedTorsoPath(
  jointMap: ReadonlyMap<number, CueSkeletonJoint>,
  scale: number,
): { paths: CueSkeletonPath[]; anchoredJoints: Set<number> } {
  const anchoredJoints = new Set<number>();
  const ls = jointMap.get(5);
  const rs = jointMap.get(6);
  const rh = jointMap.get(12);
  const lh = jointMap.get(11);
  const expandWidth = roundViewBoxDimension(TORSO_EXPAND_BASE_WIDTH * scale);

  if (ls && rs && rh && lh) {
    for (const idx of TORSO_CONTOUR_INDICES) {
      anchoredJoints.add(idx);
    }

    const smx = (ls.cx + rs.cx) * 0.5;
    const smy = (ls.cy + rs.cy) * 0.5;
    const hmx = (lh.cx + rh.cx) * 0.5;
    const hmy = (lh.cy + rh.cy) * 0.5;
    const axisX = hmx - smx;
    const axisY = hmy - smy;
    const axisLen = Math.hypot(axisX, axisY);

    let useWaistCurve = false;
    if (axisLen > 2) {
      const px = -axisY / axisLen;
      const py = axisX / axisLen;
      const signedWidthS = (rs.cx - ls.cx) * px + (rs.cy - ls.cy) * py;
      const signedWidthH = (rh.cx - lh.cx) * px + (rh.cy - lh.cy) * py;
      useWaistCurve =
        Math.abs(signedWidthS) > 3 * scale &&
        Math.abs(signedWidthH) > 2 * scale &&
        signedWidthS * signedWidthH > 0;
    }

    const fmt = (x: number, y: number) =>
      `${roundViewBoxDimension(x)},${roundViewBoxDimension(y)}`;

    if (useWaistCurve) {
      const wcx = (smx + hmx) * 0.5;
      const wcy = (smy + hmy) * 0.5;
      const rwMidX = (rs.cx + rh.cx) * 0.5;
      const rwMidY = (rs.cy + rh.cy) * 0.5;
      const lwMidX = (ls.cx + lh.cx) * 0.5;
      const lwMidY = (ls.cy + lh.cy) * 0.5;
      const pull = 2 * WAIST_TAPER_RATIO;
      const rwCtrlX = rwMidX + pull * (wcx - rwMidX);
      const rwCtrlY = rwMidY + pull * (wcy - rwMidY);
      const lwCtrlX = lwMidX + pull * (wcx - lwMidX);
      const lwCtrlY = lwMidY + pull * (wcy - lwMidY);

      return {
        paths: [
          {
            d: `M${fmt(ls.cx, ls.cy)} L${fmt(rs.cx, rs.cy)} Q${fmt(rwCtrlX, rwCtrlY)} ${fmt(rh.cx, rh.cy)} L${fmt(lh.cx, lh.cy)} Q${fmt(lwCtrlX, lwCtrlY)} ${fmt(ls.cx, ls.cy)} Z`,
            expandWidth,
          },
        ],
        anchoredJoints,
      };
    }

    return {
      paths: [
        {
          d: `M${fmt(ls.cx, ls.cy)} L${fmt(rs.cx, rs.cy)} L${fmt(rh.cx, rh.cy)} L${fmt(lh.cx, lh.cy)} Z`,
          expandWidth,
        },
      ],
      anchoredJoints,
    };
  }

  const visibleTorso: CueSkeletonJoint[] = [];
  for (const idx of TORSO_CONTOUR_INDICES) {
    const joint = jointMap.get(idx);
    if (joint) visibleTorso.push(joint);
  }

  if (visibleTorso.length === 3) {
    for (const joint of visibleTorso) {
      anchoredJoints.add(joint.index);
    }
    const polygonPoints = visibleTorso
      .map(
        (joint) =>
          `${roundViewBoxDimension(joint.cx)},${roundViewBoxDimension(joint.cy)}`,
      )
      .join(" L");
    return {
      paths: [{ d: `M${polygonPoints} Z`, expandWidth }],
      anchoredJoints,
    };
  }

  const edgePaths: CueSkeletonPath[] = [];
  for (const [from, to] of TORSO_EDGE_PAIRS) {
    const a = jointMap.get(from);
    const b = jointMap.get(to);
    if (!a || !b) continue;
    anchoredJoints.add(from);
    anchoredJoints.add(to);
    const ra = (JOINT_RADII[from] ?? 1.1) * scale;
    const rb = (JOINT_RADII[to] ?? 1.1) * scale;
    const d = buildTaperedCapsulePath(a.cx, a.cy, ra, b.cx, b.cy, rb);
    if (d) edgePaths.push({ d });
  }
  return { paths: edgePaths, anchoredJoints };
}

function buildLimbLayer(
  jointMap: ReadonlyMap<number, CueSkeletonJoint>,
  torsoAnchoredJoints: ReadonlySet<number>,
  chain: readonly [number, number, number],
  scale: number,
  openAtAnchoredRoot: boolean,
): CueSkeletonBodyLayer | null {
  const [rootIdx, midIdx, tipIdx] = chain;
  const root = jointMap.get(rootIdx);
  const mid = jointMap.get(midIdx);
  const tip = jointMap.get(tipIdx);

  const outlinePaths: CueSkeletonPath[] = [];
  const fillPaths: CueSkeletonPath[] = [];

  const pushSegment = (
    a: CueSkeletonJoint,
    b: CueSkeletonJoint,
    openStart: boolean,
  ) => {
    const ra = (JOINT_RADII[a.index] ?? 1.0) * scale;
    const rb = (JOINT_RADII[b.index] ?? 0.7) * scale;
    const fillD = buildTaperedCapsulePath(a.cx, a.cy, ra, b.cx, b.cy, rb);
    if (fillD) fillPaths.push({ d: fillD });

    const outlineD = openStart
      ? buildTaperedCapsulePath(a.cx, a.cy, ra, b.cx, b.cy, rb, true)
      : fillD;
    if (outlineD) outlinePaths.push({ d: outlineD });
  };

  if (root && mid) {
    pushSegment(
      root,
      mid,
      openAtAnchoredRoot && torsoAnchoredJoints.has(rootIdx),
    );
    if (tip) {
      pushSegment(mid, tip, openAtAnchoredRoot);
    }
  } else if (mid && tip) {
    pushSegment(mid, tip, false);
  }

  return fillPaths.length > 0 ? { outlinePaths, fillPaths } : null;
}

/**
 * Builds layered curved torso, leg, and arm SVG geometry from projected body
 * joints (`5..16`) with configurable scale bounds for Cue Lane or Body Framing.
 */
export function buildHumanBodyLayers(
  joints: readonly CueSkeletonJoint[],
  options?: HumanBodyLayerOptions,
): {
  bodyLayers: CueSkeletonBodyLayer[];
  headRadius: number;
} {
  if (joints.length === 0) {
    return { bodyLayers: [], headRadius: BASE_HEAD_RADIUS };
  }

  const maxScale = options?.maxScale ?? MAX_BODY_SCALE;
  const maxHeadRadius = options?.maxHeadRadius ?? MAX_HEAD_RADIUS;

  const jointMap = new Map<number, CueSkeletonJoint>();
  for (const joint of joints) {
    jointMap.set(joint.index, joint);
  }

  const scale = computeBodyScale(jointMap, maxScale);
  const headRadius = roundViewBoxDimension(
    Math.max(
      MIN_HEAD_RADIUS,
      Math.min(maxHeadRadius, BASE_HEAD_RADIUS * scale),
    ),
  );
  const layers: CueSkeletonBodyLayer[] = [];

  const { paths: torsoPaths, anchoredJoints: torsoAnchoredJoints } =
    buildCurvedTorsoPath(jointMap, scale);

  // Unify torso + legs in the base layer so hips flow smoothly into thighs
  const baseOutlinePaths: CueSkeletonPath[] = [...torsoPaths];
  const baseFillPaths: CueSkeletonPath[] = [...torsoPaths];

  for (const chain of LEG_CHAINS) {
    const legLayer = buildLimbLayer(
      jointMap,
      torsoAnchoredJoints,
      chain,
      scale,
      false,
    );
    if (legLayer) {
      baseOutlinePaths.push(...legLayer.fillPaths);
      baseFillPaths.push(...legLayer.fillPaths);
    }
  }

  if (baseFillPaths.length > 0) {
    layers.push({
      outlinePaths: baseOutlinePaths,
      fillPaths: baseFillPaths,
    });
  }

  // Layer arms above the base body so crossed arms/hands stay outlined over torso
  for (const chain of ARM_CHAINS) {
    const armLayer = buildLimbLayer(
      jointMap,
      torsoAnchoredJoints,
      chain,
      scale,
      true,
    );
    if (armLayer) layers.push(armLayer);
  }

  return { bodyLayers: layers, headRadius };
}

/**
 * Projects normalized `[y, x, score]` MoveNet keypoints into an aspect-correct
 * SVG coordinate space matching `aspectRatio` (defaulting to `4:3`) using
 * `threshold` confidence thresholding (defaulting to `0.5`) without extra
 * horizontal mirroring. Nose (`0`) is projected separately as `head`,
 * eyes/ears (`1..4`) and facial edges are omitted, body joints/segments
 * (`5..16`) follow `SKELETON_EDGES`, and `bodyLayers` orders torso, legs, and
 * arms so overlapping hands and limbs stay outlined over the body.
 */
export function projectCueSkeleton(
  keypoints: Keypoints,
  aspectRatio: number = DEFAULT_CUE_ASPECT_RATIO,
  threshold: number = CUE_POSE_THRESHOLD,
): CueSkeletonProjection {
  const safeAspect =
    Number.isFinite(aspectRatio) && aspectRatio > 0
      ? aspectRatio
      : DEFAULT_CUE_ASPECT_RATIO;
  const safeThreshold =
    Number.isFinite(threshold) && threshold >= 0
      ? threshold
      : CUE_POSE_THRESHOLD;
  const height = CUE_SVG_HEIGHT;
  const width = roundViewBoxDimension(height * safeAspect);

  const nose = keypoints[NOSE_KEYPOINT_INDEX];
  const head: CueSkeletonHead | null = isVisibleKeypoint(nose, safeThreshold)
    ? {
        cx: nose[1] * width,
        cy: nose[0] * height,
      }
    : null;

  const joints: CueSkeletonJoint[] = [];
  for (let i = FIRST_BODY_KEYPOINT_INDEX; i < keypoints.length; i++) {
    const point = keypoints[i];
    if (isVisibleKeypoint(point, safeThreshold)) {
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
    if (
      isVisibleKeypoint(kp1, safeThreshold) &&
      isVisibleKeypoint(kp2, safeThreshold)
    ) {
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

  const { bodyLayers, headRadius } = buildHumanBodyLayers(joints);

  return {
    width,
    height,
    aspectRatio: safeAspect,
    viewBox: `0 0 ${width} ${height}`,
    head,
    headRadius,
    joints,
    segments,
    bodyLayers,
  };
}

const projectionCache = new WeakMap<
  Keypoints,
  Map<string, CueSkeletonProjection>
>();

/**
 * Memoizes `projectCueSkeleton` per immutable `Keypoints` reference and
 * `(aspectRatio, threshold)` key so Cue Lane mounts, replays, and scrubs
 * reuse precomputed SVG geometry in O(1).
 */
export function getCachedCueSkeletonProjection(
  keypoints: Keypoints,
  aspectRatio: number = DEFAULT_CUE_ASPECT_RATIO,
  threshold: number = CUE_POSE_THRESHOLD,
): CueSkeletonProjection {
  const safeAspect =
    Number.isFinite(aspectRatio) && aspectRatio > 0
      ? aspectRatio
      : DEFAULT_CUE_ASPECT_RATIO;
  const safeThreshold =
    Number.isFinite(threshold) && threshold >= 0
      ? threshold
      : CUE_POSE_THRESHOLD;
  const cacheKey = `${safeAspect}:${safeThreshold}`;

  let byParams = projectionCache.get(keypoints);
  const existing = byParams?.get(cacheKey);
  if (existing) {
    return existing;
  }

  const projection = projectCueSkeleton(keypoints, safeAspect, safeThreshold);
  if (!byParams) {
    byParams = new Map();
    projectionCache.set(keypoints, byParams);
  }
  byParams.set(cacheKey, projection);
  return projection;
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

const CUE_FADE_IN_OFFSET = 0.16;

const CUE_FULL_MOTION_KEYFRAMES: Keyframe[] = [
  {
    opacity: 0,
    transform: "scale(0.86)",
    offset: 0,
    easing: "cubic-bezier(0.22, 1, 0.36, 1)",
  },
  {
    opacity: 1,
    transform: "scale(1)",
    offset: CUE_FADE_IN_OFFSET,
  },
  {
    opacity: 1,
    transform: "scale(1)",
    offset: CUE_ARRIVAL_OFFSET,
    easing: "cubic-bezier(0.22, 1, 0.36, 1)",
  },
  {
    opacity: 0,
    transform: "scale(1.32)",
    offset: 1,
  },
];

const CUE_REDUCED_MOTION_KEYFRAMES: Keyframe[] = [
  {
    opacity: 0,
    offset: 0,
  },
  {
    opacity: 1,
    offset: CUE_FADE_IN_OFFSET,
  },
  {
    opacity: 1,
    offset: CUE_ARRIVAL_OFFSET,
  },
  {
    opacity: 0,
    offset: 1,
  },
];

/**
 * Selects WAAPI motion keyframes for a Key Pose Cue: fades in smoothly near the
 * right tail of the runway and glides to the Hit-Zone, keeping the `1.32x`
 * arrival burst under normal motion while stripping decorative scaling under
 * `prefers-reduced-motion: reduce`.
 */
export function selectCueMotionKeyframes(
  prefersReducedMotion: boolean,
): Keyframe[] {
  return prefersReducedMotion
    ? CUE_REDUCED_MOTION_KEYFRAMES
    : CUE_FULL_MOTION_KEYFRAMES;
}
