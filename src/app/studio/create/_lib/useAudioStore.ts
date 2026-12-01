"use client";

import WaveSurfer from "wavesurfer.js";
import Hover from "wavesurfer.js/dist/plugins/hover.js";
import RegionsPlugin from "wavesurfer.js/dist/plugins/regions.js";
import TimelinePlugin from "wavesurfer.js/dist/plugins/timeline.js";
import ZoomPlugin from "wavesurfer.js/dist/plugins/zoom.js";
import { create } from "zustand";

export interface AudioData {
  ws: WaveSurfer | null;
  regions: ReturnType<typeof RegionsPlugin.create> | null;

  audio: File | null;
  title: string | null;
  artist: string | null;
  duration: number;
  isPlaying: boolean;
  currentTime: number;
}

export interface AudioActions {
  uploadAudio: (val: { audio: File; title: string; artist: string }) => void;
  updateMetadata: (val: { title: string; artist: string }) => void;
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
  delete: () => void;
  reset: () => void;
}

export type AudioStore = AudioData & AudioActions;

export const DEFAULT_VALUES: Readonly<AudioData> = {
  ws: null,
  regions: null,
  audio: null,
  title: null,
  artist: null,
  duration: 0,
  isPlaying: false,
  currentTime: 0,
};

export const useAudioStore = create<AudioStore>((set, get) => ({
  ...DEFAULT_VALUES,
  uploadAudio: (val) => {
    set({ ...val, isPlaying: false, currentTime: 0 });
  },

  updateMetadata: (val) => {
    set({ title: val.title, artist: val.artist });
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
      height: 80,
      barWidth: 2,
      barHeight: 0.8,
      barRadius: 12,
      cursorWidth: 1,
      waveColor: "oklch(0.711 0.019 323.02)", // --muted-foreground
      progressColor: "oklch(0.452 0.211 324.591)", // --primary
      cursorColor: "oklch(0.858 0.135 199)", // --accent
      normalize: true,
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

    let lastUpdate = 0;
    ws.on("timeupdate", (currentTime) => {
      const now = performance.now();
      if (now - lastUpdate > 50) {
        set({ currentTime });
        lastUpdate = now;
      }
    });

    ws.on("play", () => set({ isPlaying: true }));
    ws.on("pause", () => set({ isPlaying: false }));

    ws.on("finish", () => {
      ws.setTime(0);
      set({ isPlaying: false, currentTime: 0 });
    });

    ws.on("ready", () => {
      onReady?.(ws, regions);
    });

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

  delete: () => {
    set({ audio: null, title: null, artist: null });
  },

  reset: () => {
    const { ws } = get();
    if (ws) {
      ws.destroy();
    }
    set({ ...DEFAULT_VALUES });
  },
}));
