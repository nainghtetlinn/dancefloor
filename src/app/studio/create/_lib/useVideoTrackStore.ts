"use client";

import { temporal } from "zundo";
import { create, useStore } from "zustand";
import { KEYPOINT_NAMES } from "@/lib/skeleton-topology";
import type { Keypoints } from "@/stores/useMoveNetStore";

export type VideoEditorTool = "drag" | "remove";

export interface EditorKeyPose {
  id: string;
  timestamp: number;
  keypoints: Keypoints | null;
}

export interface VideoTrackMetadataInput {
  file: File;
  objectUrl: string;
  duration: number;
  width: number;
  height: number;
}

export interface VideoTrackData {
  videoFile: File | null;
  videoUrl: string | null;
  duration: number;
  videoWidth: number;
  videoHeight: number;
  keyPoses: EditorKeyPose[];
  selectedKeyPoseId: string | null;
  activeKeypointIndex: number | null;
  tool: VideoEditorTool;
  showGhost: boolean;
  detectingPoseIds: string[];
  isDetectingAll: boolean;
  detectionError: string | null;
}

export interface VideoTrackActions {
  setVideo: (input: VideoTrackMetadataInput) => void;
  clearVideo: () => void;
  reset: () => void;
  addKeyPose: (timestamp: number, keypoints?: Keypoints | null) => string;
  removeKeyPose: (id: string) => void;
  selectKeyPose: (id: string | null) => void;
  attachKeypoints: (id: string, keypoints: Keypoints) => void;
  initEmptyKeypoints: (id: string) => void;
  setActiveKeypointIndex: (index: number | null) => void;
  setTool: (tool: VideoEditorTool) => void;
  toggleGhost: () => void;
  startDrag: (keypointIndex: number) => void;
  moveKeypointLive: (keypointIndex: number, y: number, x: number) => void;
  commitDrag: (
    keypointIndex: number,
    startPoint: [number, number, number],
    endY: number,
    endX: number,
  ) => void;
  placeKeypoint: (keypointIndex: number, y: number, x: number) => void;
  removeKeypoint: (keypointIndex: number, threshold: number) => void;
  startDetectingPose: (id: string) => void;
  finishDetectingPose: (id: string) => void;
  setDetectingAll: (isDetecting: boolean) => void;
  setDetectionError: (error: string | null) => void;
}

export type VideoTrackStore = VideoTrackData & VideoTrackActions;

const KEY_POSE_DEDUPE_EPSILON_SEC = 0.02;

const DEFAULT_VALUES: VideoTrackData = {
  videoFile: null,
  videoUrl: null,
  duration: 0,
  videoWidth: 0,
  videoHeight: 0,
  keyPoses: [],
  selectedKeyPoseId: null,
  activeKeypointIndex: null,
  tool: "drag",
  showGhost: false,
  detectingPoseIds: [],
  isDetectingAll: false,
  detectionError: null,
};

function revokeObjectUrlIfPresent(url: string | null): void {
  if (
    url &&
    typeof URL !== "undefined" &&
    typeof URL.revokeObjectURL === "function"
  ) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore in non-browser test environments
    }
  }
}

function clamp(value: number, min = 0, max = 1): number {
  return Math.max(min, Math.min(max, value));
}

function normalizeTimestamp(timestamp: number, duration: number): number {
  const safe = Number.isFinite(timestamp) ? Math.max(0, timestamp) : 0;
  const clamped = duration > 0 ? Math.min(duration, safe) : safe;
  return Math.round(clamped * 1000) / 1000;
}

function cloneKeypoints(keypoints: Keypoints): Keypoints {
  return keypoints.map(
    (kp) => [kp[0], kp[1], kp[2]] as [number, number, number],
  ) as Keypoints;
}

function createEmptyKeypoints(): Keypoints {
  return Array.from({ length: KEYPOINT_NAMES.length }, () => [
    0, 0, 0,
  ]) as Keypoints;
}

function updatePoseKeypoint(
  keyPoses: readonly EditorKeyPose[],
  poseId: string | null,
  keypointIndex: number,
  updater: (kp: [number, number, number]) => [number, number, number],
): EditorKeyPose[] | null {
  if (!poseId) return null;
  const poseIdx = keyPoses.findIndex((p) => p.id === poseId);
  if (poseIdx < 0) return null;
  const pose = keyPoses[poseIdx];
  const baseKeypoints = pose.keypoints ?? createEmptyKeypoints();
  if (!baseKeypoints[keypointIndex]) return null;

  const nextKeypoints = [...baseKeypoints] as Keypoints;
  nextKeypoints[keypointIndex] = updater(baseKeypoints[keypointIndex]);

  const nextPoses = [...keyPoses];
  nextPoses[poseIdx] = { ...pose, keypoints: nextKeypoints };
  return nextPoses;
}

export function areEditorKeyPosesEqual(
  a: readonly EditorKeyPose[],
  b: readonly EditorKeyPose[],
): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const pa = a[i];
    const pb = b[i];
    if (pa.id !== pb.id || pa.timestamp !== pb.timestamp) {
      return false;
    }
    if (pa.keypoints === pb.keypoints) continue;
    if (pa.keypoints === null || pb.keypoints === null) return false;
    if (pa.keypoints.length !== pb.keypoints.length) return false;
    for (let j = 0; j < pa.keypoints.length; j++) {
      if (
        pa.keypoints[j][0] !== pb.keypoints[j][0] ||
        pa.keypoints[j][1] !== pb.keypoints[j][1] ||
        pa.keypoints[j][2] !== pb.keypoints[j][2]
      ) {
        return false;
      }
    }
  }
  return true;
}

export const useVideoTrackStore = create<VideoTrackStore>()(
  temporal(
    (set, get) => ({
      ...DEFAULT_VALUES,

      setVideo: (input) => {
        const prevUrl = get().videoUrl;
        if (prevUrl && prevUrl !== input.objectUrl) {
          revokeObjectUrlIfPresent(prevUrl);
        }
        const { resume, clear } = useVideoTrackStore.temporal.getState();
        resume();
        set({
          ...DEFAULT_VALUES,
          videoFile: input.file,
          videoUrl: input.objectUrl,
          duration: input.duration,
          videoWidth: input.width,
          videoHeight: input.height,
        });
        clear();
      },

      clearVideo: () => {
        get().reset();
      },

      reset: () => {
        revokeObjectUrlIfPresent(get().videoUrl);
        const { resume, clear } = useVideoTrackStore.temporal.getState();
        resume();
        set(DEFAULT_VALUES);
        clear();
      },

      addKeyPose: (timestamp, keypoints = null) => {
        const { duration, keyPoses } = get();
        const normalizedTime = normalizeTimestamp(timestamp, duration);
        const existing = keyPoses.find(
          (p) =>
            Math.abs(p.timestamp - normalizedTime) <
            KEY_POSE_DEDUPE_EPSILON_SEC,
        );
        if (existing) {
          set({ selectedKeyPoseId: existing.id, activeKeypointIndex: null });
          if (keypoints) {
            get().attachKeypoints(existing.id, keypoints);
          }
          return existing.id;
        }

        const id = crypto.randomUUID();
        const nextPose: EditorKeyPose = {
          id,
          timestamp: normalizedTime,
          keypoints: keypoints ? cloneKeypoints(keypoints) : null,
        };
        const nextPoses = [...keyPoses, nextPose].sort(
          (a, b) => a.timestamp - b.timestamp,
        );
        set({
          keyPoses: nextPoses,
          selectedKeyPoseId: id,
          activeKeypointIndex: null,
        });
        return id;
      },

      removeKeyPose: (id) => {
        const { keyPoses, selectedKeyPoseId } = get();
        const idx = keyPoses.findIndex((p) => p.id === id);
        if (idx < 0) return;

        const nextPoses = keyPoses.filter((p) => p.id !== id);
        let nextSelectedId = selectedKeyPoseId;
        if (selectedKeyPoseId === id) {
          const fallbackPose = nextPoses[Math.min(idx, nextPoses.length - 1)];
          nextSelectedId = fallbackPose ? fallbackPose.id : null;
        }

        set({
          keyPoses: nextPoses,
          selectedKeyPoseId: nextSelectedId,
          activeKeypointIndex: null,
        });
      },

      selectKeyPose: (id) => {
        set({ selectedKeyPoseId: id, activeKeypointIndex: null });
      },

      attachKeypoints: (id, keypoints) => {
        const { keyPoses } = get();
        const idx = keyPoses.findIndex((p) => p.id === id);
        if (idx < 0) return;

        const nextPoses = [...keyPoses];
        nextPoses[idx] = {
          ...keyPoses[idx],
          keypoints: cloneKeypoints(keypoints),
        };
        set({ keyPoses: nextPoses });
      },

      initEmptyKeypoints: (id) => {
        const { keyPoses } = get();
        const idx = keyPoses.findIndex((p) => p.id === id);
        if (idx < 0 || keyPoses[idx].keypoints !== null) return;

        const nextPoses = [...keyPoses];
        nextPoses[idx] = {
          ...keyPoses[idx],
          keypoints: createEmptyKeypoints(),
        };
        set({ keyPoses: nextPoses });
      },

      setActiveKeypointIndex: (index) => {
        set({ activeKeypointIndex: index });
      },

      setTool: (tool) => {
        set({ tool, activeKeypointIndex: null });
      },

      toggleGhost: () => {
        set((state) => ({ showGhost: !state.showGhost }));
      },

      startDrag: (keypointIndex) => {
        useVideoTrackStore.temporal.getState().pause();
        set({ activeKeypointIndex: keypointIndex });
      },

      moveKeypointLive: (keypointIndex, y, x) => {
        const { keyPoses, selectedKeyPoseId } = get();
        const nextPoses = updatePoseKeypoint(
          keyPoses,
          selectedKeyPoseId,
          keypointIndex,
          (kp) => [clamp(y), clamp(x), kp[2]],
        );
        if (nextPoses) {
          set({ keyPoses: nextPoses });
        }
      },

      commitDrag: (keypointIndex, startPoint, endY, endX) => {
        const { keyPoses, selectedKeyPoseId } = get();
        const nextY = clamp(endY);
        const nextX = clamp(endX);
        const temporalState = useVideoTrackStore.temporal.getState();

        if (nextY === startPoint[0] && nextX === startPoint[1]) {
          temporalState.resume();
          return;
        }

        const reverted = updatePoseKeypoint(
          keyPoses,
          selectedKeyPoseId,
          keypointIndex,
          () => [startPoint[0], startPoint[1], startPoint[2]],
        );
        if (reverted) {
          set({ keyPoses: reverted });
        }

        temporalState.resume();

        const committed = updatePoseKeypoint(
          get().keyPoses,
          selectedKeyPoseId,
          keypointIndex,
          () => [nextY, nextX, startPoint[2]],
        );
        if (committed) {
          set({ keyPoses: committed });
        }
      },

      placeKeypoint: (keypointIndex, y, x) => {
        const { keyPoses, selectedKeyPoseId } = get();
        const nextPoses = updatePoseKeypoint(
          keyPoses,
          selectedKeyPoseId,
          keypointIndex,
          () => [clamp(y), clamp(x), 1],
        );
        if (nextPoses) {
          set({ keyPoses: nextPoses, activeKeypointIndex: null });
        }
      },

      removeKeypoint: (keypointIndex, threshold) => {
        const { keyPoses, selectedKeyPoseId, activeKeypointIndex } = get();
        if (!selectedKeyPoseId) return;
        const pose = keyPoses.find((p) => p.id === selectedKeyPoseId);
        const kp = pose?.keypoints?.[keypointIndex];
        if (!kp || kp[2] < threshold) return;

        const nextPoses = updatePoseKeypoint(
          keyPoses,
          selectedKeyPoseId,
          keypointIndex,
          (pt) => [pt[0], pt[1], 0],
        );
        if (nextPoses) {
          set({
            keyPoses: nextPoses,
            activeKeypointIndex:
              activeKeypointIndex === keypointIndex
                ? null
                : activeKeypointIndex,
          });
        }
      },

      startDetectingPose: (id) => {
        set((state) => ({
          detectingPoseIds: state.detectingPoseIds.includes(id)
            ? state.detectingPoseIds
            : [...state.detectingPoseIds, id],
        }));
      },

      finishDetectingPose: (id) => {
        set((state) => ({
          detectingPoseIds: state.detectingPoseIds.filter(
            (item) => item !== id,
          ),
        }));
      },

      setDetectingAll: (isDetecting) => {
        set({ isDetectingAll: isDetecting });
      },

      setDetectionError: (error) => {
        set({ detectionError: error });
      },
    }),
    {
      partialize: (state) => ({ keyPoses: state.keyPoses }),
      equality: (pastState, currentState) =>
        pastState.keyPoses === currentState.keyPoses ||
        areEditorKeyPosesEqual(pastState.keyPoses, currentState.keyPoses),
    },
  ),
);

export const useTemporalVideoTrackStore = <T>(
  selector: (
    state: ReturnType<typeof useVideoTrackStore.temporal.getState>,
  ) => T,
) => useStore(useVideoTrackStore.temporal, selector);
