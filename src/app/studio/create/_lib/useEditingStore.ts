"use client";

import { temporal } from "zundo";
import { create, useStore } from "zustand";
import type { RecordedFrame } from "@/lib/choreography";
import type { Keypoints } from "@/stores/useMoveNetStore";

export type EditorTool = "drag" | "remove";

export interface EditingData {
  committedFrames: RecordedFrame[];
  frames: RecordedFrame[];
  frameIndex: number;
  activeIndex: number | null;
  tool: EditorTool;
  showGhost: boolean;
  showSnapshot: boolean;
}

export interface EditingActions {
  init: (initialFrames: readonly RecordedFrame[]) => void;
  reset: () => void;
  setFrameIndex: (index: number) => void;
  stepFrame: (delta: number) => void;
  setActiveIndex: (index: number | null) => void;
  setTool: (tool: EditorTool) => void;
  toggleGhost: () => void;
  toggleSnapshot: () => void;
  moveKeypointLive: (keypointIndex: number, y: number, x: number) => void;
  commitDrag: (
    keypointIndex: number,
    startPoint: [number, number, number],
    endY: number,
    endX: number,
  ) => void;
  placeKeypoint: (keypointIndex: number, y: number, x: number) => void;
  removeKeypoint: (keypointIndex: number, threshold: number) => void;
  markCommitted: () => void;
}

export type EditingStore = EditingData & EditingActions;

const DEFAULT_VALUES: EditingData = {
  frames: [],
  committedFrames: [],
  frameIndex: 0,
  activeIndex: null,
  tool: "drag",
  showGhost: false,
  showSnapshot: true,
};

export const useEditingStore = create<EditingStore>()(
  temporal(
    (set, get) => ({
      ...DEFAULT_VALUES,

      init: (initialFrames) => {
        const { resume, clear } = useEditingStore.temporal.getState();
        resume();
        set({
          ...DEFAULT_VALUES,
          committedFrames: cloneFrames(initialFrames),
          frames: cloneFrames(initialFrames),
        });
        clear();
      },

      reset: () => {
        const { resume, clear } = useEditingStore.temporal.getState();
        resume();
        set(DEFAULT_VALUES);
        clear();
      },

      setFrameIndex: (index) => {
        const { frames, frameIndex } = get();
        if (frames.length === 0) return;
        const clamped = Math.max(0, Math.min(frames.length - 1, index));
        if (clamped === frameIndex) return;
        set({ frameIndex: clamped, activeIndex: null });
      },

      stepFrame: (delta) => {
        const { frameIndex, setFrameIndex } = get();
        setFrameIndex(frameIndex + delta);
      },

      setActiveIndex: (index) => {
        set({ activeIndex: index });
      },

      setTool: (tool) => {
        set({ tool, activeIndex: null });
      },

      toggleGhost: () => {
        set((state) => ({ showGhost: !state.showGhost }));
      },

      toggleSnapshot: () => {
        set((state) => ({ showSnapshot: !state.showSnapshot }));
      },

      moveKeypointLive: (keypointIndex, y, x) => {
        const { frames, frameIndex } = get();
        const next = updateKeypoint(frames, frameIndex, keypointIndex, (kp) => [
          clamp(y),
          clamp(x),
          kp[2],
        ]);
        if (next) set({ frames: next });
      },

      commitDrag: (keypointIndex, startPoint, endY, endX) => {
        const { frames, frameIndex } = get();
        const nextY = clamp(endY);
        const nextX = clamp(endX);
        const temporalState = useEditingStore.temporal.getState();

        // If the point didn't move, restore cleanly without pushing an undo step
        if (nextY === startPoint[0] && nextX === startPoint[1]) {
          temporalState.resume();
          return;
        }

        // Restore the pre-drag snapshot while paused, then resume and apply the final
        // position so zundo records the entire drag gesture as a single undo entry.
        const reverted = updateKeypoint(
          frames,
          frameIndex,
          keypointIndex,
          () => [startPoint[0], startPoint[1], startPoint[2]],
        );
        if (reverted) {
          set({ frames: reverted });
        }

        temporalState.resume();

        const committed = updateKeypoint(
          get().frames,
          frameIndex,
          keypointIndex,
          () => [nextY, nextX, startPoint[2]],
        );
        if (committed) {
          set({ frames: committed });
        }
      },

      placeKeypoint: (keypointIndex, y, x) => {
        const { frames, frameIndex } = get();
        const next = updateKeypoint(frames, frameIndex, keypointIndex, () => [
          clamp(y),
          clamp(x),
          1,
        ]);
        if (next) {
          set({ frames: next, activeIndex: null });
        }
      },

      removeKeypoint: (keypointIndex, threshold) => {
        const { frames, frameIndex, activeIndex } = get();
        const kp = frames[frameIndex]?.keypoints[keypointIndex];
        if (!kp || kp[2] < threshold) return;

        const next = updateKeypoint(frames, frameIndex, keypointIndex, (pt) => [
          pt[0],
          pt[1],
          0,
        ]);
        if (next) {
          set({
            frames: next,
            activeIndex: activeIndex === keypointIndex ? null : activeIndex,
          });
        }
      },

      markCommitted: () => {
        set((state) => ({ committedFrames: cloneFrames(state.frames) }));
      },
    }),
    {
      partialize: (state) => {
        const { frames } = state;
        return { frames };
      },
      equality: (pastState, currentState) =>
        pastState.frames === currentState.frames ||
        areFramesEqual(pastState.frames, currentState.frames),
    },
  ),
);

export const useTemporalEditingStore = <T>(
  selector: (state: ReturnType<typeof useEditingStore.temporal.getState>) => T,
) => useStore(useEditingStore.temporal, selector);

export function areFramesEqual(
  a: readonly RecordedFrame[],
  b: readonly RecordedFrame[],
): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const ka = a[i].keypoints;
    const kb = b[i].keypoints;
    if (ka.length !== kb.length) return false;
    for (let j = 0; j < ka.length; j++) {
      if (
        ka[j][0] !== kb[j][0] ||
        ka[j][1] !== kb[j][1] ||
        ka[j][2] !== kb[j][2]
      ) {
        return false;
      }
    }
  }
  return true;
}

function cloneFrames(frames: readonly RecordedFrame[]): RecordedFrame[] {
  return frames.map((frame) => ({
    audioTimestamp: frame.audioTimestamp,
    keypoints: frame.keypoints.map(
      (kp) => [kp[0], kp[1], kp[2]] as [number, number, number],
    ) as Keypoints,
  }));
}

function clamp(value: number, min = 0, max = 1): number {
  return Math.max(min, Math.min(max, value));
}

function updateKeypoint(
  frames: RecordedFrame[],
  frameIndex: number,
  keypointIndex: number,
  updater: (kp: [number, number, number]) => [number, number, number],
): RecordedFrame[] | null {
  const frame = frames[frameIndex];
  if (!frame || !frame.keypoints[keypointIndex]) return null;

  const keypoints = [...frame.keypoints] as Keypoints;
  keypoints[keypointIndex] = updater(frame.keypoints[keypointIndex]);

  const next = [...frames];
  next[frameIndex] = { ...frame, keypoints };
  return next;
}
