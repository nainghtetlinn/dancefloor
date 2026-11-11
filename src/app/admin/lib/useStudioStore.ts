"use client";

import WaveSurfer from "wavesurfer.js";
import Hover from "wavesurfer.js/dist/plugins/hover.js";
import RegionsPlugin from "wavesurfer.js/dist/plugins/regions.js";
import TimelinePlugin from "wavesurfer.js/dist/plugins/timeline.js";
import ZoomPlugin from "wavesurfer.js/dist/plugins/zoom.js";
import { create } from "zustand";

export interface StudioData {
  ws: WaveSurfer | null;
  regions: ReturnType<typeof RegionsPlugin.create> | null;

  audio: File | null;
  title: string | null;
  artist: string | null;
  duration: number;
  isPlaying: boolean;
  currentTime: number;
}

export interface StudioActions {
  uploadAudio: (val: { audio: File; title: string; artist: string }) => void;
  setupWavesurfer: (
    container: HTMLDivElement,
    onReady?: (
      ws: WaveSurfer,
      rg: ReturnType<typeof RegionsPlugin.create>,
    ) => void,
  ) => void;
  destroyWavesurfer: () => void;
  play: () => void;
  pause: () => void;
  restart: () => void;
}

export type StudioStore = StudioData & StudioActions;

export const DEFAULT_VALUES: Readonly<StudioData> = {
  ws: null,
  regions: null,
  audio: null,
  title: null,
  artist: null,
  duration: 0,
  isPlaying: false,
  currentTime: 0,
};

export const useStudioStore = create<StudioStore>((set, get) => ({
  ...DEFAULT_VALUES,
  uploadAudio: (val) => {
    set({ ...val, isPlaying: false, currentTime: 0 });
  },

  setupWavesurfer: (container, onReady) => {
    const { audio, ws: existingWs } = get();
    if (!audio) return;

    if (existingWs) {
      existingWs.destroy();
    }

    const regions = RegionsPlugin.create();

    const ws = WaveSurfer.create({
      container,
      height: 100,
      barWidth: 2,
      barRadius: 12,
      cursorWidth: 1,
      waveColor: "oklch(0.711 0.019 323.02)", // --muted-foreground
      progressColor: "oklch(0.452 0.211 324.591)", // --primary
      cursorColor: "oklch(0.858 0.135 199)", // --accent
      dragToSeek: true,
      hideScrollbar: true,
      autoScroll: true,
      autoCenter: true,
      plugins: [
        TimelinePlugin.create(),
        Hover.create({
          lineColor: "oklch(0.858 0.135 199)", // --accent
          lineWidth: 2,
          labelBackground: "#555",
          labelColor: "#fff",
          labelSize: "11px",
        }),
        ZoomPlugin.create({
          scale: 0.1,
          maxZoom: 100,
        }),
        regions,
      ],
    });

    ws.on("decode", (duration) => set({ duration }));
    ws.on("timeupdate", (currentTime) => set({ currentTime }));
    ws.on("play", () => set({ isPlaying: true }));
    ws.on("pause", () => set({ isPlaying: false }));
    ws.on("finish", () => {
      ws.setTime(0);
      set({ isPlaying: false });
    });
    ws.on("ready", () => {
      onReady?.(ws, regions);
    });

    /**
     * Load audio
     */
    ws.loadBlob(audio);

    set({ ws, regions });
  },

  destroyWavesurfer: () => {
    const { ws } = get();
    if (ws) {
      ws.destroy();
      set({
        ws: null,
        regions: null,
        isPlaying: false,
        currentTime: 0,
        duration: 0,
      });
    }
  },

  play: () => {
    get().ws?.play();
  },

  pause: () => {
    get().ws?.pause();
  },

  restart: () => {
    get().ws?.setTime(0);
  },
}));
