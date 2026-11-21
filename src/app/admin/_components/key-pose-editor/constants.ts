export type EditorTool = "drag" | "remove";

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

// Adjacency map so ghost preview can draw connected bones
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

// Unique bone pairs for rendering the SVG inspector skeleton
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

// Normalized (0-100, 0-130) anatomical schematic coordinates (unmirrored camera view)
export const SCHEMATIC_COORDS: readonly [number, number][] = [
  [50, 18], // 0: Nose
  [56, 13], // 1: Left Eye
  [44, 13], // 2: Right Eye
  [64, 16], // 3: Left Ear
  [36, 16], // 4: Right Ear
  [67, 36], // 5: Left Shoulder
  [33, 36], // 6: Right Shoulder
  [79, 56], // 7: Left Elbow
  [21, 56], // 8: Right Elbow
  [86, 76], // 9: Left Wrist
  [14, 76], // 10: Right Wrist
  [60, 72], // 11: Left Hip
  [40, 72], // 12: Right Hip
  [62, 97], // 13: Left Knee
  [38, 97], // 14: Right Knee
  [63, 120], // 15: Left Ankle
  [37, 120], // 16: Right Ankle
];

// Canvas dimensions for the editor (same 4:3 ratio as the recorder's 640×480)
export const CANVAS_W = 640;
export const CANVAS_H = 480;

// Hit-test radius in CSS pixels
export const HIT_RADIUS = 14;
