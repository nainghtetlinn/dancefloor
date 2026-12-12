import { DEFAULT_POSE_THRESHOLD } from "@/app/(client)/_lib/pose-comparison";
import type { VideoKeyPose } from "@/lib/choreography";
import {
  buildHumanBodyLayers,
  CUE_SVG_HEIGHT,
  type CueSkeletonJoint,
  type CueSkeletonProjection,
  DEFAULT_CUE_ASPECT_RATIO,
  roundViewBoxDimension,
} from "@/lib/cue-lane";
import { mirrorKeypoints } from "@/lib/skeleton-topology";
import type { Keypoints } from "@/stores/useMoveNetStore";

export type BodyFramingProfile =
  | "full-body"
  | "half-body-waist"
  | "half-body-chest";

export type FramingSilhouetteProjection = Omit<
  CueSkeletonProjection,
  "joints" | "segments"
>;

const LOWER_BODY_INDICES = [13, 14, 15, 16] as const;
const HIP_INDICES = [11, 12] as const;
const MAX_PORTRAIT_HALF_WIDTH = 0.4;

interface StandingTemplate {
  noseY: number;
  shoulderY: number;
  shoulderDx: number;
  elbowY: number;
  elbowDx: number;
  wristY: number;
  wristDx: number;
  hipY?: number;
  hipDx?: number;
  kneeY?: number;
  kneeDx?: number;
  ankleY?: number;
  ankleDx?: number;
  /** Visual-only lower-chest torso contour anchor for chest-up rendering. */
  visualChestHemY?: number;
  visualChestHemDx?: number;
}

const STANDING_TEMPLATES: Record<BodyFramingProfile, StandingTemplate> = {
  "full-body": {
    noseY: 0.14,
    shoulderY: 0.24,
    shoulderDx: 0.068,
    elbowY: 0.38,
    elbowDx: 0.095,
    wristY: 0.5,
    wristDx: 0.115,
    hipY: 0.5,
    hipDx: 0.046,
    kneeY: 0.69,
    kneeDx: 0.054,
    ankleY: 0.87,
    ankleDx: 0.062,
  },
  "half-body-waist": {
    noseY: 0.18,
    shoulderY: 0.34,
    shoulderDx: 0.115,
    elbowY: 0.57,
    elbowDx: 0.155,
    wristY: 0.76,
    wristDx: 0.18,
    hipY: 0.8,
    hipDx: 0.082,
  },
  "half-body-chest": {
    noseY: 0.23,
    shoulderY: 0.45,
    shoulderDx: 0.155,
    elbowY: 0.73,
    elbowDx: 0.205,
    wristY: 0.84,
    wristDx: 0.165,
    visualChestHemY: 0.82,
    visualChestHemDx: 0.115,
  },
};

const FRAMING_BODY_LAYER_OPTIONS = {
  maxScale: 2.2,
  maxHeadRadius: 7.0,
} as const;

export type BodyFramingHint =
  | "Show full body"
  | "Show upper body"
  | "Step back"
  | "Move closer"
  | "Center in outline"
  | "Hold still...";

export interface FramingAlignmentOptions {
  mirrorCamera: boolean;
  threshold?: number;
}

export interface FramingAlignmentResult {
  isAligned: boolean;
  hint: BodyFramingHint;
}

const PROFILE_EVALUATION_CONFIG: Record<
  BodyFramingProfile,
  {
    requiredIndices: readonly number[];
    spanLowerPair: readonly [number, number];
    includeHipsInCenter: boolean;
    spanBand: { min: number; max: number };
  }
> = {
  "full-body": {
    requiredIndices: [0, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16],
    spanLowerPair: [15, 16],
    includeHipsInCenter: true,
    spanBand: { min: 0.55, max: 0.86 },
  },
  "half-body-waist": {
    requiredIndices: [0, 5, 6, 7, 8, 9, 10, 11, 12],
    spanLowerPair: [11, 12],
    includeHipsInCenter: true,
    spanBand: { min: 0.42, max: 0.8 },
  },
  "half-body-chest": {
    requiredIndices: [0, 5, 6, 7, 8, 9, 10],
    spanLowerPair: [5, 6],
    includeHipsInCenter: false,
    spanBand: { min: 0.13, max: 0.34 },
  },
};

const SAFE_FRAME_MARGIN_X = 0.04;
const SAFE_FRAME_MARGIN_Y = 0.04;
const CENTER_CORRIDOR_HALF_WIDTH = 0.12;

function isValidKeypoint(
  kp: readonly [number, number, number] | undefined,
  threshold: number,
): kp is readonly [number, number, number] {
  return (
    kp !== undefined &&
    Number.isFinite(kp[0]) &&
    Number.isFinite(kp[1]) &&
    Number.isFinite(kp[2]) &&
    kp[2] >= threshold
  );
}

function hasValidJoint(
  keypoints: VideoKeyPose["keypoints"],
  indices: readonly number[],
  threshold: number,
): boolean {
  for (const idx of indices) {
    if (isValidKeypoint(keypoints[idx], threshold)) {
      return true;
    }
  }
  return false;
}

function resolveSafeAspectRatio(aspectRatio: number): number {
  return Number.isFinite(aspectRatio) && aspectRatio > 0
    ? aspectRatio
    : DEFAULT_CUE_ASPECT_RATIO;
}

function resolveHorizontalScale(
  template: StandingTemplate,
  safeAspect: number,
): number {
  const aspectCorrection = DEFAULT_CUE_ASPECT_RATIO / safeAspect;
  const maxBaseDx = Math.max(
    template.shoulderDx,
    template.elbowDx,
    template.wristDx,
    template.hipDx ?? 0,
    template.kneeDx ?? 0,
    template.ankleDx ?? 0,
    template.visualChestHemDx ?? 0,
  );
  if (maxBaseDx <= 0) return aspectCorrection;
  return Math.min(aspectCorrection, MAX_PORTRAIT_HALF_WIDTH / maxBaseDx);
}

/**
 * Classifies a Track's required Body Framing coverage from its choreography
 * `keyPoses` using the canonical MoveNet confidence threshold. When strictly
 * more than half of the Key Poses are half-body (no valid knees/ankles),
 * selects the dominant half-body profile (`half-body-waist` vs `half-body-chest`).
 */
export function classifyFramingProfile(
  keyPoses: readonly VideoKeyPose[],
  threshold: number = DEFAULT_POSE_THRESHOLD,
): BodyFramingProfile {
  if (keyPoses.length === 0) {
    return "full-body";
  }

  let fullBodyCount = 0;
  let waistCount = 0;
  let chestCount = 0;

  for (const pose of keyPoses) {
    if (hasValidJoint(pose.keypoints, LOWER_BODY_INDICES, threshold)) {
      fullBodyCount += 1;
    } else if (hasValidJoint(pose.keypoints, HIP_INDICES, threshold)) {
      waistCount += 1;
    } else {
      chestCount += 1;
    }
  }

  const halfBodyCount = waistCount + chestCount;
  if (halfBodyCount > fullBodyCount) {
    return waistCount >= chestCount ? "half-body-waist" : "half-body-chest";
  }

  return "full-body";
}

/**
 * Returns constant neutral standing skeleton `[y, x, score]` coordinates in
 * normalized `[0, 1]` space centered around `x = 0.5` for the given profile.
 */
export function getFramingSilhouetteKeypoints(
  profile: BodyFramingProfile,
  aspectRatio: number = DEFAULT_CUE_ASPECT_RATIO,
): Keypoints {
  const template = STANDING_TEMPLATES[profile];
  const safeAspect = resolveSafeAspectRatio(aspectRatio);
  const dxScale = resolveHorizontalScale(template, safeAspect);
  const kps = Array.from({ length: 17 }, () => [0, 0, 0]) as Keypoints;

  const setPair = (
    leftIndex: number,
    rightIndex: number,
    y: number,
    dx: number,
  ) => {
    const scaledDx = dx * dxScale;
    kps[leftIndex] = [y, 0.5 + scaledDx, 1];
    kps[rightIndex] = [y, 0.5 - scaledDx, 1];
  };

  kps[0] = [template.noseY, 0.5, 1];
  setPair(5, 6, template.shoulderY, template.shoulderDx);
  setPair(7, 8, template.elbowY, template.elbowDx);
  setPair(9, 10, template.wristY, template.wristDx);

  if (template.hipY !== undefined && template.hipDx !== undefined) {
    setPair(11, 12, template.hipY, template.hipDx);
  }
  if (template.kneeY !== undefined && template.kneeDx !== undefined) {
    setPair(13, 14, template.kneeY, template.kneeDx);
  }
  if (template.ankleY !== undefined && template.ankleDx !== undefined) {
    setPair(15, 16, template.ankleY, template.ankleDx);
  }

  return kps;
}

/**
 * Projects a constant neutral standing Framing Silhouette into SVG viewBox
 * coordinates aligned 1:1 with MoveNet's normalized `[0, 1]` camera frame.
 */
export function projectFramingSilhouette(
  profile: BodyFramingProfile,
  aspectRatio: number = DEFAULT_CUE_ASPECT_RATIO,
): FramingSilhouetteProjection {
  const safeAspect = resolveSafeAspectRatio(aspectRatio);
  const height = CUE_SVG_HEIGHT;
  const width = roundViewBoxDimension(height * safeAspect);
  const keypoints = getFramingSilhouetteKeypoints(profile, safeAspect);
  const template = STANDING_TEMPLATES[profile];

  const head = {
    cx: keypoints[0][1] * width,
    cy: keypoints[0][0] * height,
  };

  const joints: CueSkeletonJoint[] = [];
  for (let i = 5; i < keypoints.length; i++) {
    const point = keypoints[i];
    if (point[2] >= 1) {
      joints.push({
        index: i,
        cx: point[1] * width,
        cy: point[0] * height,
      });
    }
  }

  // Close chest-up torso contour gracefully at the ribcage hem without exposing fake hip keypoints
  if (
    profile === "half-body-chest" &&
    template.visualChestHemY !== undefined &&
    template.visualChestHemDx !== undefined
  ) {
    const dxScale = resolveHorizontalScale(template, safeAspect);
    const hemDx = template.visualChestHemDx * dxScale;
    joints.push(
      {
        index: 11,
        cx: (0.5 + hemDx) * width,
        cy: template.visualChestHemY * height,
      },
      {
        index: 12,
        cx: (0.5 - hemDx) * width,
        cy: template.visualChestHemY * height,
      },
    );
  }

  const { bodyLayers, headRadius } = buildHumanBodyLayers(
    joints,
    FRAMING_BODY_LAYER_OPTIONS,
  );

  return {
    width,
    height,
    aspectRatio: safeAspect,
    viewBox: `0 0 ${width} ${height}`,
    head,
    headRadius,
    bodyLayers,
  };
}

/**
 * Returns the initial prompt hint before the first live MoveNet pose resolves.
 */
export function getInitialFramingHint(
  profile: BodyFramingProfile,
): BodyFramingHint {
  return profile === "full-body" ? "Show full body" : "Show upper body";
}

/**
 * Normalizes incoming MoveNet keypoints into screen space matching `mirrorCamera`
 * (`x -> 1 - x` and Left/Right index swap) while returning `null` for null or
 * incomplete frames.
 */
export function normalizeFramingKeypoints(
  keypoints: Keypoints | null,
  mirrorCamera: boolean,
): Keypoints | null {
  if (!keypoints || keypoints.length < 17) {
    return null;
  }
  return mirrorCamera ? (mirrorKeypoints(keypoints) as Keypoints) : keypoints;
}

/**
 * Evaluates a live MoveNet pose frame against the Track's framing profile
 * in priority order: (1) required joints visible, (2) safe frame margins,
 * (3) vertical distance/scale band, and (4) horizontal centering corridor.
 */
export function evaluateFramingAlignment(
  keypoints: Keypoints | null,
  profile: BodyFramingProfile,
  options: FramingAlignmentOptions,
): FramingAlignmentResult {
  const missingHint = getInitialFramingHint(profile);
  const screenKeypoints = normalizeFramingKeypoints(
    keypoints,
    options.mirrorCamera,
  );
  if (!screenKeypoints) {
    return { isAligned: false, hint: missingHint };
  }

  const threshold = options.threshold ?? DEFAULT_POSE_THRESHOLD;
  const config = PROFILE_EVALUATION_CONFIG[profile];

  // 1. Required joints visible
  for (const idx of config.requiredIndices) {
    if (!isValidKeypoint(screenKeypoints[idx], threshold)) {
      return { isAligned: false, hint: missingHint };
    }
  }

  // 2. Safe frame margins (unclipped edges)
  let clippedVertically = false;
  let clippedHorizontally = false;
  for (const idx of config.requiredIndices) {
    const [y, x] = screenKeypoints[idx];
    if (y < SAFE_FRAME_MARGIN_Y || y > 1 - SAFE_FRAME_MARGIN_Y) {
      clippedVertically = true;
    }
    if (x < SAFE_FRAME_MARGIN_X || x > 1 - SAFE_FRAME_MARGIN_X) {
      clippedHorizontally = true;
    }
  }
  if (clippedVertically) {
    return { isAligned: false, hint: "Step back" };
  }
  if (clippedHorizontally) {
    return { isAligned: false, hint: "Center in outline" };
  }

  // 3. Scale / distance fit
  const [lowerA, lowerB] = config.spanLowerPair;
  const lowerMidY =
    (screenKeypoints[lowerA][0] + screenKeypoints[lowerB][0]) * 0.5;
  const verticalSpan = lowerMidY - screenKeypoints[0][0];
  if (verticalSpan < config.spanBand.min) {
    return { isAligned: false, hint: "Move closer" };
  }
  if (verticalSpan > config.spanBand.max) {
    return { isAligned: false, hint: "Step back" };
  }

  // 4. Horizontal centering
  const shouldersMidX = (screenKeypoints[5][1] + screenKeypoints[6][1]) * 0.5;
  const centerX = config.includeHipsInCenter
    ? (shouldersMidX +
        (screenKeypoints[11][1] + screenKeypoints[12][1]) * 0.5) *
      0.5
    : shouldersMidX;
  if (Math.abs(centerX - 0.5) > CENTER_CORRIDOR_HALF_WIDTH) {
    return { isAligned: false, hint: "Center in outline" };
  }

  return { isAligned: true, hint: "Hold still..." };
}

export const FRAMING_LOCK_IN_MS = 700;

export interface FramingLockInState {
  alignedSinceMs: number | null;
  progress: number;
  isComplete: boolean;
}

export const INITIAL_FRAMING_LOCK_IN_STATE: FramingLockInState = {
  alignedSinceMs: null,
  progress: 0,
  isComplete: false,
};

/**
 * Advances continuous alignment lock-in progress (`0 → 1`) across `~700ms`
 * and resets immediately to `0` if alignment breaks.
 */
export function stepFramingLockIn(
  state: FramingLockInState,
  isAligned: boolean,
  nowMs: number,
): FramingLockInState {
  if (!isAligned) {
    return INITIAL_FRAMING_LOCK_IN_STATE;
  }

  const alignedSinceMs = state.alignedSinceMs ?? nowMs;
  const elapsedMs = Math.max(0, nowMs - alignedSinceMs);
  const progress = Math.min(1, elapsedMs / FRAMING_LOCK_IN_MS);

  return {
    alignedSinceMs,
    progress,
    isComplete: progress >= 1,
  };
}
