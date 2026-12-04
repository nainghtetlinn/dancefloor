import { SKELETON_EDGES } from "@/lib/skeleton-topology";
import type { Keypoints } from "@/stores/useMoveNetStore";

export type PoseJudgment = "Perfect!" | "Nice!" | "Good!" | "Okay!" | "Miss!";

export interface ComparePosesOptions {
  /** Aligns Player horizontal coordinates (`1 - x`) to canonical screen space. */
  mirrorCamera: boolean;
  /** Minimum Player keypoint confidence threshold. Defaults to `0.3`. */
  threshold?: number;
  /** Minimum target Key Pose confidence threshold. Defaults to `0.3`. */
  targetThreshold?: number;
}

export const DEFAULT_POSE_THRESHOLD = 0.3;

const LEFT_SHOULDER = 5;
const RIGHT_SHOULDER = 6;
const LEFT_HIP = 11;
const RIGHT_HIP = 12;

/**
 * Maps each MoveNet COCO keypoint index to its horizontally mirrored partner
 * (`Left` ↔ `Right`) so `x -> 1 - x` preserves visual screen-space correspondence.
 */
const MIRROR_KEYPOINT_INDEX_MAP: readonly number[] = [
  0, // 0: Nose
  2, // 1: Left Eye -> Right Eye
  1, // 2: Right Eye -> Left Eye
  4, // 3: Left Ear -> Right Ear
  3, // 4: Right Ear -> Left Ear
  6, // 5: Left Shoulder -> Right Shoulder
  5, // 6: Right Shoulder -> Left Shoulder
  8, // 7: Left Elbow -> Right Elbow
  7, // 8: Right Elbow -> Left Elbow
  10, // 9: Left Wrist -> Right Wrist
  9, // 10: Right Wrist -> Left Wrist
  12, // 11: Left Hip -> Right Hip
  11, // 12: Right Hip -> Left Hip
  14, // 13: Left Knee -> Right Knee
  13, // 14: Right Knee -> Left Knee
  16, // 15: Left Ankle -> Right Ankle
  15, // 16: Right Ankle -> Left Ankle
];

export function getMirroredKeypointIndex(index: number): number {
  return MIRROR_KEYPOINT_INDEX_MAP[index] ?? index;
}

/**
 * Mirrors `[y, x, score]` keypoints horizontally (`x -> 1 - x`) and swaps
 * paired `Left` ↔ `Right` MoveNet indices so keypoints stay aligned with a
 * horizontally flipped image.
 */
export function mirrorKeypoints(keypoints: Keypoints): Keypoints {
  return keypoints.map((_, index) => {
    const srcIdx = getMirroredKeypointIndex(index);
    const kp = keypoints[srcIdx] ?? keypoints[index];
    return [kp[0], 1 - kp[1], kp[2]];
  });
}

const MIN_SCALE = 1e-4;
const FALLBACK_SCALE = 0.25;
const POSITION_SIGMA = 0.42;
const POSITION_DENOM = 2 * POSITION_SIGMA * POSITION_SIGMA;

// Down-weight facial keypoints (1-4) and torso anchors while emphasizing dynamic limb joints
const KEYPOINT_WEIGHTS: readonly number[] = [
  0.3, // 0: Nose
  0.05, // 1: Left Eye
  0.05, // 2: Right Eye
  0.05, // 3: Left Ear
  0.05, // 4: Right Ear
  0.4, // 5: Left Shoulder
  0.4, // 6: Right Shoulder
  1.1, // 7: Left Elbow
  1.1, // 8: Right Elbow
  1.3, // 9: Left Wrist
  1.3, // 10: Right Wrist
  0.4, // 11: Left Hip
  0.4, // 12: Right Hip
  1.1, // 13: Left Knee
  1.1, // 14: Right Knee
  1.3, // 15: Left Ankle
  1.3, // 16: Right Ankle
];

interface Point2D {
  x: number;
  y: number;
}

interface PoseReferenceFrame {
  center: Point2D;
  scale: number;
}

function isFacialDetailKeypoint(index: number): boolean {
  return index >= 1 && index <= 4;
}

function isTorsoAnchorKeypoint(index: number): boolean {
  return (
    index === LEFT_SHOULDER ||
    index === RIGHT_SHOULDER ||
    index === LEFT_HIP ||
    index === RIGHT_HIP
  );
}

function getEdgeWeight(a: number, b: number): number {
  if (isFacialDetailKeypoint(a) || isFacialDetailKeypoint(b)) return 0.05;
  if (isTorsoAnchorKeypoint(a) && isTorsoAnchorKeypoint(b)) return 0.4;
  return 1.3;
}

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

function midpoint(a: Point2D, b: Point2D): Point2D {
  return { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 };
}

function distance(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function computeCentroid(
  points: readonly (Point2D | null)[],
  indices: readonly number[],
): Point2D {
  let sumX = 0;
  let sumY = 0;
  for (const idx of indices) {
    const pt = points[idx]!;
    sumX += pt.x;
    sumY += pt.y;
  }
  const count = indices.length || 1;
  return { x: sumX / count, y: sumY / count };
}

function computeBoundingExtent(
  points: readonly (Point2D | null)[],
  indices: readonly number[],
): number {
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const idx of indices) {
    const pt = points[idx]!;
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  }

  if (!Number.isFinite(minX)) return FALLBACK_SCALE;
  const extent = Math.hypot(maxX - minX, maxY - minY);
  return extent > MIN_SCALE ? extent : FALLBACK_SCALE;
}

function computePoseReferenceFrame(
  points: readonly (Point2D | null)[],
  sharedValidIndices: readonly number[],
  hasHips: boolean,
  hasShoulders: boolean,
): PoseReferenceFrame {
  const center = hasHips
    ? midpoint(points[LEFT_HIP]!, points[RIGHT_HIP]!)
    : hasShoulders
      ? midpoint(points[LEFT_SHOULDER]!, points[RIGHT_SHOULDER]!)
      : computeCentroid(points, sharedValidIndices);

  let scale: number | null = null;
  if (hasHips && hasShoulders) {
    const shoulderMid = midpoint(
      points[LEFT_SHOULDER]!,
      points[RIGHT_SHOULDER]!,
    );
    const hipMid = midpoint(points[LEFT_HIP]!, points[RIGHT_HIP]!);
    const torsoDist = distance(shoulderMid, hipMid);
    if (torsoDist > MIN_SCALE) scale = torsoDist;
  }

  if (scale === null && hasShoulders) {
    const shoulderWidth = distance(
      points[LEFT_SHOULDER]!,
      points[RIGHT_SHOULDER]!,
    );
    if (shoulderWidth > MIN_SCALE) scale = shoulderWidth;
  }

  return {
    center,
    scale: scale ?? computeBoundingExtent(points, sharedValidIndices),
  };
}

function computePositionScore(
  playerPoints: readonly (Point2D | null)[],
  targetPoints: readonly (Point2D | null)[],
  recordedIndices: readonly number[],
  playerFrame: PoseReferenceFrame,
  targetFrame: PoseReferenceFrame,
): number {
  let weightedSum = 0;
  let totalWeight = 0;

  for (const idx of recordedIndices) {
    const weight = KEYPOINT_WEIGHTS[idx] ?? 1;
    totalWeight += weight;

    const playerPt = playerPoints[idx];
    const targetPt = targetPoints[idx];
    if (!playerPt || !targetPt) {
      continue;
    }

    const px = (playerPt.x - playerFrame.center.x) / playerFrame.scale;
    const py = (playerPt.y - playerFrame.center.y) / playerFrame.scale;
    const tx = (targetPt.x - targetFrame.center.x) / targetFrame.scale;
    const ty = (targetPt.y - targetFrame.center.y) / targetFrame.scale;

    const distSq = (px - tx) * (px - tx) + (py - ty) * (py - ty);
    weightedSum += weight * Math.exp(-distSq / POSITION_DENOM);
  }

  return totalWeight > 0 ? weightedSum / totalWeight : 0;
}

function computeLimbScore(
  playerPoints: readonly (Point2D | null)[],
  targetPoints: readonly (Point2D | null)[],
): { score: number; hasEdges: boolean } {
  let weightedSum = 0;
  let totalWeight = 0;

  for (const [a, b] of SKELETON_EDGES) {
    const ta = targetPoints[a];
    const tb = targetPoints[b];
    if (!ta || !tb) continue;

    const tvx = tb.x - ta.x;
    const tvy = tb.y - ta.y;
    const tLen = Math.hypot(tvx, tvy);
    if (tLen <= MIN_SCALE) continue;

    const weight = getEdgeWeight(a, b);
    totalWeight += weight;

    const pa = playerPoints[a];
    const pb = playerPoints[b];
    if (!pa || !pb) continue;

    const pvx = pb.x - pa.x;
    const pvy = pb.y - pa.y;
    const pLen = Math.hypot(pvx, pvy);
    if (pLen <= MIN_SCALE) continue;

    const cos = Math.max(
      -1,
      Math.min(1, (tvx * pvx + tvy * pvy) / (tLen * pLen)),
    );
    const similarity = Math.max(0, cos);
    weightedSum += weight * similarity;
  }

  if (totalWeight === 0) {
    return { score: 0, hasEdges: false };
  }

  return { score: weightedSum / totalWeight, hasEdges: true };
}

/**
 * Clamps a Pose Score to an integer in `[0, 100]`.
 */
export function clampPoseScore(score: number): number {
  if (!Number.isFinite(score)) return 0;
  return Math.max(0, Math.min(100, Math.round(score)));
}

/**
 * Maps a numeric Pose Score (`0–100`) to its canonical Pose Judgment tier.
 */
export function scoreToPoseJudgment(score: number): PoseJudgment {
  const clamped = clampPoseScore(score);
  if (clamped > 85) return "Perfect!";
  if (clamped > 75) return "Nice!";
  if (clamped > 65) return "Good!";
  if (clamped > 35) return "Okay!";
  return "Miss!";
}

/**
 * Compares the Player's live pose against a canonical recorded Key Pose using
 * mirror alignment, adult-to-child translation/scale normalization, and exclusion
 * of keypoints absent or below threshold in the recorded Key Pose.
 */
export function comparePoses(
  playerKeypoints: Keypoints | null,
  targetKeypoints: Keypoints,
  options: ComparePosesOptions,
): number {
  if (!playerKeypoints || playerKeypoints.length === 0) return 0;

  const playerThreshold = options.threshold ?? DEFAULT_POSE_THRESHOLD;
  const targetThreshold = options.targetThreshold ?? DEFAULT_POSE_THRESHOLD;
  const count = Math.min(playerKeypoints.length, targetKeypoints.length);
  if (count === 0) return 0;

  const targetPoints: (Point2D | null)[] = new Array(count).fill(null);
  const playerPoints: (Point2D | null)[] = new Array(count).fill(null);
  const recordedIndices: number[] = [];
  const sharedValidIndices: number[] = [];

  for (let i = 0; i < count; i++) {
    const tKp = targetKeypoints[i];
    if (!isValidKeypoint(tKp, targetThreshold)) continue;

    recordedIndices.push(i);
    targetPoints[i] = { x: tKp[1], y: tKp[0] };

    const pSrcIdx = options.mirrorCamera ? getMirroredKeypointIndex(i) : i;
    const pKp =
      pSrcIdx < playerKeypoints.length ? playerKeypoints[pSrcIdx] : undefined;
    if (isValidKeypoint(pKp, playerThreshold)) {
      playerPoints[i] = {
        x: options.mirrorCamera ? 1 - pKp[1] : pKp[1],
        y: pKp[0],
      };
      sharedValidIndices.push(i);
    }
  }

  if (recordedIndices.length === 0 || sharedValidIndices.length === 0) {
    return 0;
  }

  const hasJointPair = (a: number, b: number) =>
    playerPoints[a] !== null &&
    playerPoints[b] !== null &&
    targetPoints[a] !== null &&
    targetPoints[b] !== null;

  const hasHips = hasJointPair(LEFT_HIP, RIGHT_HIP);
  const hasShoulders = hasJointPair(LEFT_SHOULDER, RIGHT_SHOULDER);

  const targetFrame = computePoseReferenceFrame(
    targetPoints,
    sharedValidIndices,
    hasHips,
    hasShoulders,
  );
  const playerFrame = computePoseReferenceFrame(
    playerPoints,
    sharedValidIndices,
    hasHips,
    hasShoulders,
  );

  const positionScore = computePositionScore(
    playerPoints,
    targetPoints,
    recordedIndices,
    playerFrame,
    targetFrame,
  );
  const limb = computeLimbScore(playerPoints, targetPoints);

  const combined = limb.hasEdges
    ? 0.5 * positionScore + 0.5 * limb.score
    : positionScore;

  return clampPoseScore(combined * 100);
}
