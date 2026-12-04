// MoveNet 17-keypoint names (COCO order)
export const KEYPOINT_NAMES = [
  "Nose",
  "Left Eye",
  "Right Eye",
  "Left Ear",
  "Right Ear",
  "Left Shoulder",
  "Right Shoulder",
  "Left Elbow",
  "Right Elbow",
  "Left Wrist",
  "Right Wrist",
  "Left Hip",
  "Right Hip",
  "Left Knee",
  "Right Knee",
  "Left Ankle",
  "Right Ankle",
] as const;

export type KeypointName = (typeof KEYPOINT_NAMES)[number];

// Unique bone pairs connecting the 17 MoveNet keypoints
export const SKELETON_EDGES: readonly [number, number][] = [
  [0, 1],
  [0, 2],
  [1, 3],
  [2, 4],
  [5, 6],
  [5, 7],
  [7, 9],
  [6, 8],
  [8, 10],
  [5, 11],
  [6, 12],
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
];

/**
 * Maps each MoveNet COCO keypoint index to its horizontally mirrored partner
 * (`Left` ↔ `Right`) so `x -> 1 - x` preserves visual screen-space correspondence.
 */
export const MIRROR_KEYPOINT_INDEX_MAP: readonly number[] = [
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

/**
 * Returns the horizontally mirrored MoveNet keypoint index (`Left` ↔ `Right`).
 */
export function getMirroredKeypointIndex(index: number): number {
  return MIRROR_KEYPOINT_INDEX_MAP[index] ?? index;
}

/**
 * Mirrors `[y, x, score]` keypoints horizontally (`x -> 1 - x`) and swaps
 * paired `Left` ↔ `Right` MoveNet indices so keypoints stay aligned with a
 * horizontally flipped image.
 */
export function mirrorKeypoints(
  keypoints: readonly [number, number, number][],
): [number, number, number][] {
  return keypoints.map((_, index) => {
    const srcIdx = getMirroredKeypointIndex(index);
    const kp = keypoints[srcIdx] ?? keypoints[index];
    return [kp[0], 1 - kp[1], kp[2]];
  });
}

// Bidirectional adjacency map so renderers can quickly look up connected bones
export const KEYPOINT_CONNECTIONS: Record<number, number[]> = {
  0: [1, 2],
  1: [0, 3],
  2: [0, 4],
  3: [1],
  4: [2],
  5: [6, 7, 11],
  6: [5, 8, 12],
  7: [5, 9],
  8: [6, 10],
  9: [7],
  10: [8],
  11: [5, 12, 13],
  12: [6, 11, 14],
  13: [11, 15],
  14: [12, 16],
  15: [13],
  16: [14],
};
