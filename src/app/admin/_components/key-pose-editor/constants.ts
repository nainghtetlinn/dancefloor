export type EditorTool = "drag" | "remove";

// Re-export canonical MoveNet 17-keypoint skeleton topology
export {
  KEYPOINT_CONNECTIONS,
  KEYPOINT_NAMES,
  type KeypointName,
  SKELETON_EDGES,
} from "@/lib/skeleton-topology";

// Normalized (0-100, 0-130) anatomical schematic coordinates (unmirrored camera view for SVG inspector)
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
