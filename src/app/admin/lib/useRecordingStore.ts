"use client";

import { create } from "zustand";
import type { Keypoints } from "@/stores/useMoveNetStore";

export interface RecordedFrame {
  audioTimestamp: number;
  keypoints: Keypoints;
}

export interface KeyPose {
  frameIndex: number;
  audioTimestamp: number;
  keypoints: Keypoints;
}

export interface RecordedTake {
  id: string;
  frames: RecordedFrame[];
  keyPoses?: KeyPose[];
}

export type RecordingStatus = "idle" | "countdown" | "recording";

export interface RecordingData {
  status: RecordingStatus;
  countdown: number;
  pendingFrames: RecordedFrame[];
  takes: RecordedTake[];
  selectedTakeId: string | null;
}

export interface RecordingActions {
  startCountdown: () => void;
  tickCountdown: () => void;
  pushFrame: (frame: RecordedFrame) => void;
  stopRecording: () => void;
  cancelRecording: () => void;
  selectTake: (id: string | null) => void;
  updateTakeFrames: (id: string, frames: RecordedFrame[]) => void;
  deleteTake: (id: string) => void;
  addKeyPose: (takeId: string, pose: KeyPose) => void;
  removeKeyPose: (takeId: string, frameIndex: number) => void;
  toggleKeyPose: (takeId: string, pose: KeyPose) => void;
}

export type RecordingStore = RecordingData & RecordingActions;

const DEFAULT_VALUES: RecordingData = {
  status: "idle",
  countdown: 5,
  pendingFrames: [],
  takes: [],
  selectedTakeId: null,
};

export const useRecordingStore = create<RecordingStore>((set, get) => ({
  ...DEFAULT_VALUES,

  startCountdown: () => {
    set({ status: "countdown", countdown: 5, pendingFrames: [] });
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

  pushFrame: (frame) => {
    set((state) => ({ pendingFrames: [...state.pendingFrames, frame] }));
  },

  stopRecording: () => {
    const { pendingFrames } = get();
    if (pendingFrames.length === 0) {
      set({ status: "idle", pendingFrames: [] });
      return;
    }
    const take: RecordedTake = {
      id: crypto.randomUUID(),
      frames: pendingFrames,
      keyPoses: [],
    };
    set((state) => ({
      status: "idle",
      pendingFrames: [],
      takes: [...state.takes, take],
    }));
  },

  cancelRecording: () => {
    set({ status: "idle", countdown: 5, pendingFrames: [] });
  },

  selectTake: (id) => {
    set({ selectedTakeId: id });
  },

  updateTakeFrames: (id, frames) => {
    set((state) => ({
      takes: state.takes.map((t) => {
        if (t.id !== id) return t;
        const keyPoses = (t.keyPoses ?? []).map((kp) => {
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
        return { ...t, frames, keyPoses };
      }),
    }));
  },

  deleteTake: (id) => {
    set((state) => ({
      takes: state.takes.filter((t) => t.id !== id),
      selectedTakeId: state.selectedTakeId === id ? null : state.selectedTakeId,
    }));
  },

  addKeyPose: (takeId, pose) => {
    set((state) => ({
      takes: state.takes.map((t) => {
        if (t.id !== takeId) return t;
        const currentPoses = t.keyPoses ?? [];
        if (currentPoses.some((p) => p.frameIndex === pose.frameIndex))
          return t;
        const nextPoses = [...currentPoses, pose].sort(
          (a, b) => a.audioTimestamp - b.audioTimestamp,
        );
        return { ...t, keyPoses: nextPoses };
      }),
    }));
  },

  removeKeyPose: (takeId, frameIndex) => {
    set((state) => ({
      takes: state.takes.map((t) => {
        if (t.id !== takeId) return t;
        return {
          ...t,
          keyPoses: (t.keyPoses ?? []).filter(
            (p) => p.frameIndex !== frameIndex,
          ),
        };
      }),
    }));
  },

  toggleKeyPose: (takeId, pose) => {
    set((state) => ({
      takes: state.takes.map((t) => {
        if (t.id !== takeId) return t;
        const currentPoses = t.keyPoses ?? [];
        const exists = currentPoses.some(
          (p) => p.frameIndex === pose.frameIndex,
        );
        const nextPoses = exists
          ? currentPoses.filter((p) => p.frameIndex !== pose.frameIndex)
          : [...currentPoses, pose].sort(
              (a, b) => a.audioTimestamp - b.audioTimestamp,
            );
        return { ...t, keyPoses: nextPoses };
      }),
    }));
  },
}));
