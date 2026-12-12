import type { VideoKeyPose } from "@/lib/choreography";
import {
  buildHumanBodyLayers,
  CUE_SVG_HEIGHT,
  type CueSkeletonJoint,
  type CueSkeletonProjection,
  DEFAULT_CUE_ASPECT_RATIO,
  roundViewBoxDimension,
} from "@/lib/cue-lane";
import type { Keypoints } from "@/stores/useMoveNetStore";
import { DEFAULT_POSE_THRESHOLD } from "./pose-comparison";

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

function hasValidJoint(
  keypoints: VideoKeyPose["keypoints"],
  indices: readonly number[],
  threshold: number,
): boolean {
  for (const idx of indices) {
    const kp = keypoints[idx];
    if (
      kp !== undefined &&
      Number.isFinite(kp[0]) &&
      Number.isFinite(kp[1]) &&
      Number.isFinite(kp[2]) &&
      kp[2] >= threshold
    ) {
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
 * `keyPoses` using the canonical MoveNet confidence threshold.
 */
export function classifyFramingProfile(
  keyPoses: readonly VideoKeyPose[],
  threshold: number = DEFAULT_POSE_THRESHOLD,
): BodyFramingProfile {
  if (keyPoses.length === 0) {
    return "full-body";
  }

  let hasHip = false;
  for (const pose of keyPoses) {
    if (hasValidJoint(pose.keypoints, LOWER_BODY_INDICES, threshold)) {
      return "full-body";
    }
    if (!hasHip && hasValidJoint(pose.keypoints, HIP_INDICES, threshold)) {
      hasHip = true;
    }
  }

  return hasHip ? "half-body-waist" : "half-body-chest";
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
