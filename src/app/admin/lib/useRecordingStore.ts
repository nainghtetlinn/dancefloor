"use client";

import { create } from "zustand";
import type { Keypoints } from "@/stores/useMoveNetStore";

export interface RecordedFrame {
  audioTimestamp: number;
  keypoints: Keypoints;
}

export interface RecordedTake {
  id: string;
  frames: RecordedFrame[];
}

export type RecordingStatus = "idle" | "countdown" | "recording" | "done";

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
  startRecording: () => void;
  pushFrame: (frame: RecordedFrame) => void;
  stopRecording: () => void;
  cancelRecording: () => void;
  selectTake: (id: string | null) => void;
  updateTakeFrames: (id: string, frames: RecordedFrame[]) => void;
  deleteTake: (id: string) => void;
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

  startRecording: () => {
    set({ status: "recording", pendingFrames: [] });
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
    };
    set((state) => ({
      status: "done",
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
      takes: state.takes.map((t) => (t.id === id ? { ...t, frames } : t)),
    }));
  },

  deleteTake: (id) => {
    set((state) => ({
      takes: state.takes.filter((t) => t.id !== id),
      selectedTakeId: state.selectedTakeId === id ? null : state.selectedTakeId,
    }));
  },
}));
