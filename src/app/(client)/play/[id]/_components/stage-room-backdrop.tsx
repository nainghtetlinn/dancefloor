"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import {
  analyzeAudioFrame,
  createStageAudioAnalyzerState,
  type StageAudioAnalyzerState,
} from "../_lib/stage-audio-analyzer";
import type { AudioFrequencySample } from "../_lib/stage-audio-graph";
import {
  computeRoomGeometry,
  createStageRoomState,
  renderStageRoomFrame,
  resolveCanvasViewportSize,
  type StageAtmosphereMode,
  type StageRoomGeometry,
  type StageRoomState,
  stepStageRoomState,
} from "../_lib/stage-room-scene";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
const EMPTY_FREQUENCY_BINS = new Uint8Array(0);

function subscribeReducedMotion(onStoreChange: () => void): () => void {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return () => {};
  }
  const mediaQuery = window.matchMedia(REDUCED_MOTION_QUERY);
  mediaQuery.addEventListener("change", onStoreChange);
  return () => mediaQuery.removeEventListener("change", onStoreChange);
}

function getReducedMotionSnapshot(): boolean {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return false;
  }
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

function getReducedMotionServerSnapshot(): boolean {
  return false;
}

interface StageRoomBackdropProps {
  mode?: StageAtmosphereMode;
  sampleAudioFrequencyData?: () => AudioFrequencySample | null;
}

/**
 * Play-Stage-scoped full-viewport 2D canvas rendering an open two-plane room
 * (deep midnight-indigo Stage Wall meeting a beat-reactive anchored perspective
 * Stage Floor along a glowing rear corner seam, with no side walls or ceiling).
 */
export function StageRoomBackdrop({
  mode = "idle",
  sampleAudioFrequencyData,
}: StageRoomBackdropProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const geometryRef = useRef<StageRoomGeometry>(computeRoomGeometry(0, 0));
  const stateRef = useRef<StageRoomState>(createStageRoomState({ mode }));
  const analyzerRef = useRef<StageAudioAnalyzerState>(
    createStageAudioAnalyzerState(),
  );
  const sampleAudioRef = useRef(sampleAudioFrequencyData);
  sampleAudioRef.current = sampleAudioFrequencyData;

  const prefersReducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot,
  );

  // Track container viewport size and clamped devicePixelRatio
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctxRef.current = ctx;

    const resizeFromDimensions = (width: number, height: number) => {
      const dpr =
        typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
      const viewport = resolveCanvasViewportSize(width, height, dpr);

      if (viewport.width <= 0 || viewport.height <= 0) {
        geometryRef.current = computeRoomGeometry(0, 0);
        return;
      }

      if (
        canvas.width !== viewport.pixelWidth ||
        canvas.height !== viewport.pixelHeight
      ) {
        canvas.width = viewport.pixelWidth;
        canvas.height = viewport.pixelHeight;
      }
      ctx.setTransform(viewport.dpr, 0, 0, viewport.dpr, 0, 0);
      geometryRef.current = computeRoomGeometry(
        viewport.width,
        viewport.height,
      );
      renderStageRoomFrame(ctx, stateRef.current, geometryRef.current);
    };

    const syncFromContainer = () => {
      const rect = container.getBoundingClientRect();
      resizeFromDimensions(rect.width, rect.height);
    };

    syncFromContainer();

    if (typeof ResizeObserver === "function") {
      const observer = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry) return;
        resizeFromDimensions(entry.contentRect.width, entry.contentRect.height);
      });
      observer.observe(container);
      return () => {
        observer.disconnect();
      };
    }

    window.addEventListener("resize", syncFromContainer);
    return () => {
      window.removeEventListener("resize", syncFromContainer);
    };
  }, []);

  // Drive animation loop for idle/playing and static rendering for paused/reduced-motion
  useEffect(() => {
    const renderCurrentFrame = () => {
      const ctx = ctxRef.current;
      if (!ctx) return;
      renderStageRoomFrame(ctx, stateRef.current, geometryRef.current);
    };

    const stepWithAudio = (dtSec: number) => {
      if (prefersReducedMotion) {
        analyzerRef.current = createStageAudioAnalyzerState();
        stateRef.current = stepStageRoomState(stateRef.current, {
          dtSec: 0,
          mode,
          prefersReducedMotion: true,
        });
        return;
      }

      const sample =
        mode === "playing" ? (sampleAudioRef.current?.() ?? null) : null;
      const analyzerMode =
        mode === "playing" && sample === null ? "idle" : mode;
      analyzerRef.current = analyzeAudioFrame(analyzerRef.current, {
        bins: sample?.bins ?? EMPTY_FREQUENCY_BINS,
        dtSec,
        sampleRate: sample?.sampleRate,
        mode: analyzerMode,
      });

      stateRef.current = stepStageRoomState(stateRef.current, {
        dtSec,
        mode,
        prefersReducedMotion: false,
        audio: analyzerRef.current,
      });
    };

    stepWithAudio(0);
    renderCurrentFrame();

    if (mode === "paused" || prefersReducedMotion) {
      return;
    }

    let rafId = 0;
    let lastTimestampMs: number | null = null;

    const tick = (timestampMs: number) => {
      const dtSec =
        lastTimestampMs === null ? 0 : (timestampMs - lastTimestampMs) / 1000;
      lastTimestampMs = timestampMs;

      stepWithAudio(dtSec);
      renderCurrentFrame();

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [mode, prefersReducedMotion]);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      data-stage-room-layer={mode}
      data-reduced-motion={prefersReducedMotion ? "true" : "false"}
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden bg-[#050614]"
    >
      <canvas ref={canvasRef} className="block size-full" />
    </div>
  );
}
