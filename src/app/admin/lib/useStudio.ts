"use client";

import { create } from "zustand";

export interface StudioData {
  audio: File | null;
  title: string | null;
  artist: string | null;
}

export interface StudioActions {
  uploadAudio: (val: { audio: File; title: string; artist: string }) => void;
}

export type StudioStore = StudioData & StudioActions;

export const DEFAULT_VALUES: Readonly<StudioData> = {
  audio: null,
  title: null,
  artist: null,
};

export const useStudioStore = create<StudioStore>((set) => ({
  ...DEFAULT_VALUES,
  uploadAudio: (val) => {
    set(val);
  },
}));
