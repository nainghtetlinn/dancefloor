"use client";

import { AlertTriangle } from "lucide-react";
import {
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { CueLane } from "@/components/cue-lane";
import { useCueLaneSync } from "@/hooks/use-cue-lane-sync";
import type { VideoKeyPose } from "@/lib/choreography";
import {
  type ChromaKeyRenderer,
  createChromaKeyRenderer,
  fitStageDimensions,
  type StageDimensions,
} from "@/lib/chroma-key";
import { cn } from "@/lib/utils";

interface VideoChromaPreviewProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  videoUrl: string;
  videoWidth: number;
  videoHeight: number;
  keyPoses: readonly VideoKeyPose[];
  isPlaying: boolean;
  cueSeekVersion: number;
}

export function VideoChromaPreview({
  videoRef,
  videoUrl,
  videoWidth,
  videoHeight,
  keyPoses,
  isPlaying,
  cueSeekVersion,
}: VideoChromaPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageBoundsRef = useRef<HTMLDivElement | null>(null);
  const chromaRendererRef = useRef<ChromaKeyRenderer | null>(null);

  const [webglError, setWebglError] = useState<string | null>(null);
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });

  const getPlaybackTime = useCallback(() => {
    return videoRef.current?.currentTime ?? 0;
  }, [videoRef]);

  const {
    activeCues,
    cueRunKey,
    syncCuesAtTime,
    resetCueCrossing,
    registerCueSync,
    registerHitZonePulse,
  } = useCueLaneSync(getPlaybackTime);

  const stageSize: StageDimensions = fitStageDimensions({
    videoWidth,
    videoHeight,
    viewportWidth: viewportSize.width,
    viewportHeight: viewportSize.height,
  });
  const hasMeasuredStage = stageSize.width > 0 && stageSize.height > 0;

  // Reset WAAPI cue runs on manual seeks / restarts
  // biome-ignore lint/correctness/useExhaustiveDependencies: cueSeekVersion intentionally forces a fresh CueLane run on manual scrub/restart
  useEffect(() => {
    resetCueCrossing();
    syncCuesAtTime(getPlaybackTime(), keyPoses, {
      emitPlaybackSync: isPlaying,
    });
  }, [
    cueSeekVersion,
    getPlaybackTime,
    isPlaying,
    keyPoses,
    resetCueCrossing,
    syncCuesAtTime,
  ]);

  // Measure inner padding-free bounds container for natural-aspect stage sizing
  useLayoutEffect(() => {
    const el = stageBoundsRef.current;
    if (!el) return;

    const update = () => {
      setViewportSize({
        width: el.clientWidth,
        height: el.clientHeight,
      });
    };
    update();

    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Initialize WebGL chroma-key renderer on mount
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const result = createChromaKeyRenderer(canvas);
    if (!result.ok) {
      setWebglError(result.error);
      return;
    }

    setWebglError(null);
    chromaRendererRef.current = result.renderer;

    return () => {
      chromaRendererRef.current = null;
      result.renderer.dispose();
    };
  }, []);

  // Keep WebGL viewport matched to natural-aspect canvas dimensions
  useEffect(() => {
    const renderer = chromaRendererRef.current;
    if (!renderer || !hasMeasuredStage) return;
    const dpr =
      typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    renderer.resize(
      Math.round(stageSize.width * dpr),
      Math.round(stageSize.height * dpr),
    );
    const video = videoRef.current;
    if (video && video.readyState >= 2) {
      renderer.renderFrame(video);
    }
  }, [hasMeasuredStage, stageSize.width, stageSize.height, videoRef]);

  // Render current video frame on load/seek and sync CueLane
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !videoUrl) return;

    const renderCurrent = () => {
      const renderer = chromaRendererRef.current;
      if (renderer && video.readyState >= 2) {
        renderer.renderFrame(video);
      }
      syncCuesAtTime(video.currentTime || 0, keyPoses, {
        emitPlaybackSync: !video.paused,
      });
    };

    if (video.readyState >= 2) {
      renderCurrent();
    }

    video.addEventListener("loadeddata", renderCurrent);
    video.addEventListener("seeked", renderCurrent);
    return () => {
      video.removeEventListener("loadeddata", renderCurrent);
      video.removeEventListener("seeked", renderCurrent);
    };
  }, [videoRef, videoUrl, keyPoses, syncCuesAtTime]);

  // Smooth rAF WebGL + CueLane render loop while playing
  useEffect(() => {
    if (!isPlaying) return;

    let rafId = 0;
    const tick = () => {
      const video = videoRef.current;
      const renderer = chromaRendererRef.current;
      if (video) {
        if (renderer && video.readyState >= 2) {
          renderer.renderFrame(video);
        }
        syncCuesAtTime(video.currentTime || 0, keyPoses, {
          emitPlaybackSync: !video.paused,
        });
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      resetCueCrossing();
    };
  }, [isPlaying, videoRef, keyPoses, resetCueCrossing, syncCuesAtTime]);

  return (
    <div className="relative flex h-[420px] w-full flex-1 flex-col items-center justify-center overflow-hidden rounded-lg border border-border/70 bg-[#090915] p-3 pb-10 shadow-inner sm:h-[480px]">
      {/* Hidden local MP4 <video> element driving WebGL frames & audio */}
      {/* biome-ignore lint/a11y/useMediaCaption: Local green-screen MP4 preview */}
      <video
        ref={videoRef}
        src={videoUrl}
        playsInline
        preload="auto"
        aria-hidden="true"
        tabIndex={-1}
        className="pointer-events-none absolute size-px opacity-0"
      />

      {/* Ambient Stage Lighting backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 bg-[radial-gradient(circle_at_25%_15%,rgba(34,211,238,0.16),transparent_55%),radial-gradient(circle_at_75%_15%,rgba(217,70,239,0.16),transparent_55%)]"
      />

      {/* Padding-free bounds container for natural-aspect Main Stage sizing */}
      <div
        ref={stageBoundsRef}
        className="relative z-10 flex size-full min-h-0 items-center justify-center"
      >
        <div
          className="relative flex max-h-full max-w-full items-center justify-center"
          style={
            hasMeasuredStage
              ? {
                  width: `${stageSize.width}px`,
                  height: `${stageSize.height}px`,
                }
              : { width: "100%", height: "100%" }
          }
        >
          {/* Neon Stage Floor */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-[14%] top-[calc(100%-8px)] z-0 h-9"
            style={{ perspective: "220px" }}
          >
            <div
              className={cn(
                "size-full border border-cyan-300/45 bg-[linear-gradient(90deg,rgba(34,211,238,0.18)_0%,rgba(217,70,239,0.2)_50%,rgba(34,211,238,0.16)_100%)] shadow-[0_0_20px_rgba(217,70,239,0.3)]",
                isPlaying ? "opacity-95" : "opacity-65",
              )}
              style={{
                transform: "rotateX(58deg)",
                transformOrigin: "top center",
              }}
            />
          </div>

          <canvas
            ref={canvasRef}
            aria-label="Chroma-keyed green-screen preview"
            className="relative z-10 block size-full"
          />

          {webglError && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 rounded-md border border-destructive/40 bg-black/80 p-4 text-center">
              <AlertTriangle className="size-6 text-amber-400" />
              <p className="font-medium text-sm text-white">
                WebGL chroma-key preview unavailable
              </p>
              <p className="text-muted-foreground text-xs">{webglError}</p>
            </div>
          )}
        </div>
      </div>

      {/* Synced Cue Lane */}
      <CueLane
        activeCues={activeCues}
        cueRunKey={cueRunKey}
        videoAspectRatio={stageSize.aspectRatio}
        isPlaying={isPlaying}
        getPlaybackTime={getPlaybackTime}
        registerCueSync={registerCueSync}
        registerHitZonePulse={registerHitZonePulse}
      />
    </div>
  );
}
