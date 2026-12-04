"use client";

import { create } from "zustand";
import type { KeyPose, RecordedFrame } from "@/lib/choreography";
import { revokeSnapshotUrls } from "./frame-snapshot";

export interface RecordedTake {
  id: string;
  frames: RecordedFrame[];
  keyPoses: KeyPose[];
  snapshots: (Blob | null)[];
  recordedMirror: boolean;
}

export type RecordingStatus = "idle" | "countdown" | "recording";
export type TakeStage = "editor" | "preview";

export interface RecordingData {
  status: RecordingStatus;
  countdown: number;
  pendingFrames: RecordedFrame[];
  pendingSnapshots: (Blob | null)[];
  take: RecordedTake | null;
  trash: RecordedTake | null;
  stage: TakeStage;
}

export interface RecordingActions {
  startCountdown: () => void;
  tickCountdown: () => void;
  pushFrame: (frame: RecordedFrame, snapshot?: Blob | null) => void;
  stopRecording: (recordedMirror?: boolean) => void;
  cancelRecording: () => void;
  deleteTake: () => void;
  recoverTake: () => void;
  setStage: (stage: TakeStage) => void;
  reset: () => void;
  updateTakeFrames: (frames: RecordedFrame[]) => void;
  addKeyPose: (pose: KeyPose) => void;
  removeKeyPose: (frameIndex: number) => void;
  toggleKeyPose: (pose: KeyPose) => void;
}

export type RecordingStore = RecordingData & RecordingActions;

const DEFAULT_VALUES: RecordingData = {
  status: "idle",
  countdown: 5,
  pendingFrames: [],
  pendingSnapshots: [],
  take: null,
  trash: null,
  stage: "editor",
};

function revokeAllRecordingUrls(
  state: Pick<RecordingData, "pendingSnapshots" | "take" | "trash">,
): void {
  revokeSnapshotUrls(state.pendingSnapshots);
  revokeSnapshotUrls(state.take?.snapshots);
  revokeSnapshotUrls(state.trash?.snapshots);
}

export const useRecordingStore = create<RecordingStore>((set, get) => ({
  ...DEFAULT_VALUES,

  startCountdown: () => {
    revokeAllRecordingUrls(get());
    set({
      status: "countdown",
      countdown: 5,
      pendingFrames: [],
      pendingSnapshots: [],
      take: null,
      trash: null,
    });
  },

  tickCountdown: () => {
    const { countdown } = get();
    const next = countdown - 1;
    if (next <= 0) {
      set({ status: "recording", countdown: 0 });
    } else {
      set({ countdown: next });
    }
  },

  pushFrame: (frame, snapshot = null) => {
    set((state) => ({
      pendingFrames: [...state.pendingFrames, frame],
      pendingSnapshots: [...state.pendingSnapshots, snapshot],
    }));
  },

  stopRecording: (recordedMirror = true) => {
    const { pendingFrames, pendingSnapshots, take: existingTake } = get();
    if (pendingFrames.length === 0) {
      revokeSnapshotUrls(pendingSnapshots);
      set({ status: "idle", pendingFrames: [], pendingSnapshots: [] });
      return;
    }
    revokeSnapshotUrls(existingTake?.snapshots);
    const take: RecordedTake = {
      id: crypto.randomUUID(),
      frames: pendingFrames,
      keyPoses: [],
      snapshots: pendingSnapshots,
      recordedMirror,
    };
    set({
      status: "idle",
      pendingFrames: [],
      pendingSnapshots: [],
      take,
      stage: "editor",
    });
  },

  cancelRecording: () => {
    revokeSnapshotUrls(get().pendingSnapshots);
    set({
      status: "idle",
      countdown: 5,
      pendingFrames: [],
      pendingSnapshots: [],
    });
  },

  deleteTake: () => {
    const { take: oldTake, trash: oldTrash } = get();
    if (!oldTake) return;
    revokeSnapshotUrls(oldTrash?.snapshots);
    set({ take: null, trash: oldTake, stage: "editor" });
  },

  recoverTake: () => {
    const oldTake = get().trash;
    if (!oldTake) return;
    set({ take: oldTake, trash: null, stage: "editor" });
  },

  setStage: (stage) => {
    set({ stage });
  },

  reset: () => {
    revokeAllRecordingUrls(get());
    set({ ...DEFAULT_VALUES });
  },

  updateTakeFrames: (frames) => {
    set((state) => {
      if (!state.take) return state;
      const keyPoses = state.take.keyPoses.map((kp) => {
        const frame = frames[kp.frameIndex];
        if (frame) {
          return {
            ...kp,
            audioTimestamp: frame.audioTimestamp,
            keypoints: frame.keypoints,
          };
        }
        return kp;
      });
      return { take: { ...state.take, frames, keyPoses } };
    });
  },

  addKeyPose: (pose) => {
    set((state) => {
      if (!state.take) return state;
      if (state.take.keyPoses.some((p) => p.frameIndex === pose.frameIndex)) {
        return state;
      }
      const keyPoses = [...state.take.keyPoses, pose].sort(
        (a, b) => a.audioTimestamp - b.audioTimestamp,
      );
      return { take: { ...state.take, keyPoses } };
    });
  },

  removeKeyPose: (frameIndex) => {
    set((state) => {
      if (!state.take) return state;
      return {
        take: {
          ...state.take,
          keyPoses: state.take.keyPoses.filter(
            (p) => p.frameIndex !== frameIndex,
          ),
        },
      };
    });
  },

  toggleKeyPose: (pose) => {
    set((state) => {
      if (!state.take) return state;
      const exists = state.take.keyPoses.some(
        (p) => p.frameIndex === pose.frameIndex,
      );
      const keyPoses = exists
        ? state.take.keyPoses.filter((p) => p.frameIndex !== pose.frameIndex)
        : [...state.take.keyPoses, pose].sort(
            (a, b) => a.audioTimestamp - b.audioTimestamp,
          );
      return { take: { ...state.take, keyPoses } };
    });
  },
}));
