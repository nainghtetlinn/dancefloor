"use client";

import WaveSurfer from "wavesurfer.js";
import Hover from "wavesurfer.js/dist/plugins/hover.js";
import RegionsPlugin from "wavesurfer.js/dist/plugins/regions.js";
import TimelinePlugin from "wavesurfer.js/dist/plugins/timeline.js";
import ZoomPlugin from "wavesurfer.js/dist/plugins/zoom.js";
import { create } from "zustand";
import type { SeekOrigin, TimelineTransport } from "./timeline-transport";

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

  // ── TimelineTransport Methods ─────────────────────────────────
  seek: (seconds: number, origin?: SeekOrigin) => void;
  onTimeUpdate: (callback: (time: number) => void) => () => void;
  onSeek: (callback: (time: number, origin: SeekOrigin) => void) => () => void;
  onFinish: (callback: () => void) => () => void;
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

// Transport listener sets shared by the store adapter
const timeUpdateListeners = new Set<(time: number) => void>();
const seekListeners = new Set<(time: number, origin: SeekOrigin) => void>();
const finishListeners = new Set<() => void>();

export const useAudioStore = create<AudioStore>((set, get) => ({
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
      for (const listener of timeUpdateListeners) {
        listener(currentTime);
      }
    });

    ws.on("play", () => set({ isPlaying: true }));
    ws.on("pause", () => set({ isPlaying: false }));

    ws.on("finish", () => {
      ws.setTime(0);
      set({ isPlaying: false, currentTime: 0 });
      for (const listener of finishListeners) {
        listener();
      }
    });

    // WaveSurfer user interaction events (waveform clicks / scrubbing)
    ws.on("interaction", (newTime) => {
      set({ currentTime: newTime });
      for (const listener of seekListeners) {
        listener(newTime, "user");
      }
    });

    ws.on("dragstart", (relativeX) => {
      const duration = ws.getDuration() || 0;
      const t = relativeX * duration;
      set({ currentTime: t });
      for (const listener of seekListeners) {
        listener(t, "user");
      }
    });

    regions.on("region-clicked", (reg) => {
      set({ currentTime: reg.start });
      for (const listener of seekListeners) {
        listener(reg.start, "user");
      }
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
    get().seek(0, "clock");
  },

  seek: (seconds: number, origin: SeekOrigin = "clock") => {
    const { ws, duration } = get();
    const clamped = Math.max(0, Math.min(duration || 0, seconds));
    if (ws) {
      ws.setTime(clamped);
    }
    set({ currentTime: clamped });

    for (const listener of seekListeners) {
      listener(clamped, origin);
    }
    for (const listener of timeUpdateListeners) {
      listener(clamped);
    }
  },

  onTimeUpdate: (callback: (time: number) => void) => {
    timeUpdateListeners.add(callback);
    return () => {
      timeUpdateListeners.delete(callback);
    };
  },

  onSeek: (callback: (time: number, origin: SeekOrigin) => void) => {
    seekListeners.add(callback);
    return () => {
      seekListeners.delete(callback);
    };
  },

  onFinish: (callback: () => void) => {
    finishListeners.add(callback);
    return () => {
      finishListeners.delete(callback);
    };
  },
}));

/**
 * Stable, headless adapter satisfying the TimelineTransport interface
 * backed by the active useAudioStore instance.
 */
class AudioStoreTimelineTransport implements TimelineTransport {
  get currentTime(): number {
    return useAudioStore.getState().currentTime;
  }

  get duration(): number {
    return useAudioStore.getState().duration;
  }

  get isPlaying(): boolean {
    return useAudioStore.getState().isPlaying;
  }

  seek(seconds: number, origin: SeekOrigin = "clock"): void {
    useAudioStore.getState().seek(seconds, origin);
  }

  play(): void {
    useAudioStore.getState().play();
  }

  pause(): void {
    useAudioStore.getState().pause();
  }

  onTimeUpdate(callback: (time: number) => void): () => void {
    return useAudioStore.getState().onTimeUpdate(callback);
  }

  onSeek(callback: (time: number, origin: SeekOrigin) => void): () => void {
    return useAudioStore.getState().onSeek(callback);
  }

  onFinish(callback: () => void): () => void {
    return useAudioStore.getState().onFinish(callback);
  }
}

export const audioTransport: TimelineTransport =
  new AudioStoreTimelineTransport();
