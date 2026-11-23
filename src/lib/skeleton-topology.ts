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
