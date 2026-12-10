"use client";

import {
  AlertTriangle,
  Camera,
  CameraOff,
  Cpu,
  Loader2,
  Play,
  RefreshCw,
} from "lucide-react";
import type { ReactNode, RefObject } from "react";
import { Button } from "@/components/ui/button";
import type { StageDimensions } from "@/lib/chroma-key";
import { cn, formatDuration } from "@/lib/utils";
import {
  POSE_JUDGMENT_POPUP_DURATION_SEC,
  type PoseJudgmentPopup,
} from "../_lib/play-stage-scoring";
import {
  type CameraReadiness,
  getCameraReadinessLabel,
  getMoveNetReadinessLabel,
  getStageSetupRetryLabel,
  type MoveNetReadiness,
  type PlayStageCameraMode,
  type StageAtmosphereMode,
  type StageSetupRetryAction,
} from "../_lib/play-stage-session";
import type { PoseJudgment } from "../_lib/pose-comparison";

const STAGE_TELEMETRY_CLASS =
  "pointer-events-none absolute top-1 z-20 select-none font-mono text-white/45 text-xs uppercase tabular-nums tracking-[0.10em] sm:top-1.5";

const FLOOR_ANIMATION_BY_MODE: Record<StageAtmosphereMode, string> = {
  idle: "animate-[stage-floor-idle_5s_ease-in-out_infinite] motion-reduce:animate-none",
  playing:
    "animate-[stage-floor-playing_1.6s_ease-in-out_infinite] motion-reduce:animate-none",
  paused: "opacity-55",
};

const JUDGMENT_POPUP_STYLES: Record<PoseJudgment, string> = {
  "Perfect!":
    "border-cyan-400/85 text-cyan-300 shadow-[0_0_16px_rgba(34,211,238,0.5)]",
  "Nice!":
    "border-fuchsia-300/85 text-fuchsia-200 shadow-[0_0_16px_rgba(217,70,239,0.48)]",
  "Good!":
    "border-green-400/85 text-green-300 shadow-[0_0_16px_rgba(74,222,128,0.42)]",
  "Okay!":
    "border-amber-400/85 text-amber-200 shadow-[0_0_16px_rgba(251,191,36,0.4)]",
  "Miss!":
    "border-rose-400/85 text-rose-300 shadow-[0_0_16px_rgba(251,113,133,0.4)]",
};

interface StageCanvasProps {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  stageBoundsRef: RefObject<HTMLDivElement | null>;
  stageSize: StageDimensions;
  trackVideoRef: RefObject<HTMLVideoElement | null>;
  trackVideoUrl: string | null;
  cameraVideoRef: RefObject<HTMLVideoElement | null>;
  title: string;
  currentTime: number;
  duration: number;
  showScore: boolean;
  runningScore: number | null;
  activePopups: readonly PoseJudgmentPopup[];
  cueLane?: ReactNode;
  atmosphereMode: StageAtmosphereMode;
  showCameraMonitor: boolean;
  mirrorCamera: boolean;
  showPrePlayOverlay: boolean;
  cameraMode: PlayStageCameraMode;
  cameraReadiness: CameraReadiness;
  moveNetReadiness: MoveNetReadiness;
  retryAction: StageSetupRetryAction;
  isRetryingSetup: boolean;
  onStart: () => void;
  onRetrySetup: () => void;
}

/**
 * Remaining-viewport Play Stage container with perspective neon Stage Floor
 * anchored beneath the natural-aspect WebGL chroma-keyed Main Stage canvas,
 * text-only Pose Judgment pop-ups, top-left Camera Monitor, absolute telemetry
 * readouts, and Pre-Play controls.
 */
export function StageCanvas({
  canvasRef,
  stageBoundsRef,
  stageSize,
  trackVideoRef,
  trackVideoUrl,
  cameraVideoRef,
  title,
  currentTime,
  duration,
  showScore,
  runningScore,
  activePopups,
  cueLane,
  atmosphereMode,
  showCameraMonitor,
  mirrorCamera,
  showPrePlayOverlay,
  cameraMode,
  cameraReadiness,
  moveNetReadiness,
  retryAction,
  isRetryingSetup,
  onStart,
  onRetrySetup,
}: StageCanvasProps) {
  const floorAnimationClass = FLOOR_ANIMATION_BY_MODE[atmosphereMode];
  const hasMeasuredStage = stageSize.width > 0 && stageSize.height > 0;

  return (
    <div
      data-stage-atmosphere={atmosphereMode}
      className="relative flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden pb-7 sm:pb-9"
    >
      {/* Hidden cross-origin Track MP4 element driving WebGL frames & audio */}
      {/* biome-ignore lint/a11y/useMediaCaption: Dance Track MP4 provides music audio and WebGL chroma-key frames */}
      <video
        ref={trackVideoRef}
        src={trackVideoUrl ?? undefined}
        crossOrigin="anonymous"
        playsInline
        preload="auto"
        aria-hidden="true"
        tabIndex={-1}
        className="pointer-events-none absolute size-px opacity-0"
      />

      <div
        className={cn(
          STAGE_TELEMETRY_CLASS,
          "right-4 flex flex-col gap-2 sm:right-6",
        )}
      >
        <output aria-label="Track timestamp">
          {formatDuration(currentTime)} / {formatDuration(duration)}
        </output>

        {showScore && (
          <output aria-label="Running Pose Score">
            {runningScore !== null ? `${runningScore} / 100` : "0 / 100"}
          </output>
        )}
      </div>

      {/* Viewport bounds container for natural-aspect Main Stage sizing */}
      <div
        ref={stageBoundsRef}
        className="relative flex size-full min-h-0 items-center justify-center [container-type:size]"
      >
        {/* Natural-aspect Main Stage + anchored perspective neon Stage Floor */}
        <div
          className={cn(
            "relative z-10 max-h-full max-w-full",
            !hasMeasuredStage &&
              "aspect-[4/3] w-[min(100cqw,calc(100cqh*4/3))]",
          )}
          style={
            hasMeasuredStage
              ? {
                  width: `${stageSize.width}px`,
                  height: `${stageSize.height}px`,
                }
              : undefined
          }
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-[12%] top-[calc(100%-10px)] z-0 h-11 sm:inset-x-[14%] sm:h-12"
            style={{ perspective: "260px" }}
          >
            <div
              className={cn(
                "relative size-full border border-cyan-300/45 bg-[linear-gradient(90deg,rgba(34,211,238,0.18)_0%,rgba(217,70,239,0.2)_50%,rgba(34,211,238,0.16)_100%)] shadow-[0_0_24px_rgba(217,70,239,0.35),0_0_12px_rgba(34,211,238,0.22)]",
                floorAnimationClass,
              )}
              style={{
                transform: "rotateX(58deg)",
                transformOrigin: "top center",
              }}
            />
          </div>

          <canvas
            ref={canvasRef}
            aria-label={`${title} choreography stage`}
            className="relative z-10 block size-full"
          />

          {showScore && activePopups.length > 0 && (
            <div
              role="status"
              aria-live="polite"
              className="pointer-events-none absolute top-3 right-3 z-20 flex flex-col-reverse items-end gap-1.5 sm:top-[6%] sm:right-[6%] md:top-[8%] md:right-[8%]"
            >
              {activePopups.map((popup) => (
                <span
                  key={`${popup.keyPoseIndex}-${popup.emittedAtTime}`}
                  className={cn(
                    "select-none border bg-[#111329]/88 px-3 py-1 font-bold font-mono text-xs uppercase tracking-[0.14em] backdrop-blur-sm sm:text-sm",
                    "animate-[pose-judgment-popup_ease-out_forwards] motion-reduce:animate-[pose-judgment-popup-reduced_ease-out_forwards]",
                    JUDGMENT_POPUP_STYLES[popup.judgment],
                  )}
                  style={{
                    animationDuration: `${POSE_JUDGMENT_POPUP_DURATION_SEC}s`,
                  }}
                >
                  {popup.judgment}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Top-left 4:3 Camera Monitor (hidden cleanly in Practice Mode while keeping cameraVideoRef mounted) */}
      <div
        aria-hidden={!showCameraMonitor}
        className={cn(
          "pointer-events-none absolute",
          showCameraMonitor
            ? "top-0 left-4 z-20 aspect-[4/3] w-28 overflow-hidden border border-white/20 bg-[#0b0d1e]/90 shadow-[0_0_20px_rgba(34,211,238,0.18)] backdrop-blur-sm sm:left-6 sm:w-40 md:w-44"
            : "top-0 left-0 size-px opacity-0",
        )}
      >
        <video
          ref={cameraVideoRef}
          autoPlay
          playsInline
          muted
          aria-label={showCameraMonitor ? "Camera Monitor" : undefined}
          tabIndex={-1}
          className={cn(
            "size-full object-cover",
            mirrorCamera && "scale-x-[-1]",
          )}
        />
      </div>

      {cueLane}

      {showPrePlayOverlay && (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 px-4">
          <Button
            type="button"
            size="lg"
            onClick={onStart}
            className="pointer-events-auto h-12 rounded-none border border-accent/50 bg-[#141633]/80 px-8 font-mono text-foreground text-sm uppercase tracking-[0.18em] shadow-[0_0_24px_rgba(34,211,238,0.25)] backdrop-blur-md hover:border-accent hover:bg-accent/20"
          >
            <Play className="size-4 fill-current" />
            <span>Play</span>
          </Button>

          {cameraMode !== "preparing" && (
            <div className="pointer-events-auto flex flex-col items-center justify-center gap-3 border border-white/15 bg-[#141633]/80 px-3 py-1.5 backdrop-blur-md">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.14em]",
                  cameraReadiness === "ready"
                    ? "text-accent"
                    : "text-amber-300",
                )}
              >
                {cameraReadiness === "ready" ? (
                  <Camera className="size-3.5" aria-hidden="true" />
                ) : (
                  <CameraOff className="size-3.5" aria-hidden="true" />
                )}
                <span>{getCameraReadinessLabel(cameraReadiness)}</span>
              </span>

              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.14em]",
                  moveNetReadiness === "ready"
                    ? "text-accent"
                    : moveNetReadiness === "loading"
                      ? "text-white/75"
                      : "text-amber-300",
                )}
              >
                {moveNetReadiness === "ready" ? (
                  <Cpu className="size-3.5" aria-hidden="true" />
                ) : moveNetReadiness === "loading" ? (
                  <Loader2
                    className="size-3.5 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <AlertTriangle className="size-3.5" aria-hidden="true" />
                )}
                <span>{getMoveNetReadinessLabel(moveNetReadiness)}</span>
              </span>

              {retryAction !== null && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isRetryingSetup}
                  onClick={onRetrySetup}
                  className="h-7 rounded-none border-accent/45 bg-accent/10 px-2.5 font-mono text-[11px] text-foreground uppercase tracking-wider hover:border-accent hover:bg-accent/20"
                >
                  {isRetryingSetup ? (
                    <>
                      <Loader2 className="size-3 animate-spin" />
                      <span>Retrying...</span>
                    </>
                  ) : (
                    <>
                      <RefreshCw className="size-3" />
                      <span>{getStageSetupRetryLabel(retryAction)}</span>
                    </>
                  )}
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
