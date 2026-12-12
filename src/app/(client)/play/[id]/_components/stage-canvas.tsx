"use client";

import {
  AlertTriangle,
  Camera,
  CameraOff,
  Cpu,
  Loader2,
  Play,
  RefreshCw,
  SkipForward,
  X,
} from "lucide-react";
import type { ReactNode, RefObject } from "react";
import type { PoseJudgment } from "@/app/(client)/_lib/pose-comparison";
import { Button } from "@/components/ui/button";
import type { StageDimensions } from "@/lib/chroma-key";
import { cn, formatDuration } from "@/lib/utils";
import type { BodyFramingHint, BodyFramingProfile } from "../_lib/body-framing";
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
import { FramingSilhouette } from "./framing-silhouette";

const STAGE_TELEMETRY_CLASS =
  "pointer-events-none absolute top-1 z-20 select-none font-mono text-white/45 text-xs uppercase tabular-nums tracking-[0.10em] sm:top-1.5";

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

export interface BodyFramingUiState {
  profile: BodyFramingProfile;
  hint: BodyFramingHint;
  lockInProgress: number;
}

interface StageCanvasProps {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  stageBoundsRef: RefObject<HTMLDivElement | null>;
  framingBoundsRef: RefObject<HTMLDivElement | null>;
  stageSize: StageDimensions;
  framingFrameSize: StageDimensions;
  trackVideoRef: RefObject<HTMLVideoElement | null>;
  trackVideoUrl: string | null;
  cameraVideoRef: RefObject<HTMLVideoElement | null>;
  framing: BodyFramingUiState;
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
  showFramingOverlay: boolean;
  cameraMode: PlayStageCameraMode;
  cameraReadiness: CameraReadiness;
  moveNetReadiness: MoveNetReadiness;
  retryAction: StageSetupRetryAction;
  isRetryingSetup: boolean;
  onStart: () => void;
  onCancelFraming: () => void;
  onSkipFraming: () => void;
  onRetrySetup: () => void;
}

/**
 * Remaining-viewport Play Stage container for the natural-aspect WebGL
 * chroma-keyed Main Stage canvas, text-only Pose Judgment pop-ups, top-left
 * Camera Monitor, absolute telemetry readouts, and Pre-Play controls.
 */
export function StageCanvas({
  canvasRef,
  stageBoundsRef,
  framingBoundsRef,
  stageSize,
  framingFrameSize,
  trackVideoRef,
  trackVideoUrl,
  cameraVideoRef,
  framing,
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
  showFramingOverlay,
  cameraMode,
  cameraReadiness,
  moveNetReadiness,
  retryAction,
  isRetryingSetup,
  onStart,
  onCancelFraming,
  onSkipFraming,
  onRetrySetup,
}: StageCanvasProps) {
  const hasMeasuredStage = stageSize.width > 0 && stageSize.height > 0;
  const hasMeasuredFramingFrame =
    framingFrameSize.width > 0 && framingFrameSize.height > 0;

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
        {/* Natural-aspect Main Stage */}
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

      {/* Live camera feed container: full-screen Body Framing overlay or corner 4:3 Camera Monitor */}
      <div
        ref={framingBoundsRef}
        aria-hidden={!showCameraMonitor && !showFramingOverlay}
        className={cn(
          showFramingOverlay
            ? "fixed inset-0 z-30 flex items-center justify-center bg-[#09090d] [container-type:size]"
            : cn(
                "pointer-events-none absolute",
                showCameraMonitor
                  ? "top-0 left-4 z-20 aspect-[4/3] w-28 overflow-hidden border border-white/20 bg-[#0b0d1e]/90 shadow-[0_0_20px_rgba(34,211,238,0.18)] sm:left-6 sm:w-40 md:w-44"
                  : "top-0 left-0 size-px opacity-0",
              ),
        )}
      >
        <div
          className={cn(
            showFramingOverlay
              ? cn(
                  "relative max-h-full max-w-full",
                  !hasMeasuredFramingFrame &&
                    "aspect-[4/3] w-[min(100cqw,calc(100cqh*4/3))]",
                )
              : "size-full",
          )}
          style={
            showFramingOverlay && hasMeasuredFramingFrame
              ? {
                  width: `${framingFrameSize.width}px`,
                  height: `${framingFrameSize.height}px`,
                }
              : undefined
          }
        >
          <video
            ref={cameraVideoRef}
            autoPlay
            playsInline
            muted
            aria-label={
              showFramingOverlay
                ? "Live camera for Body Framing"
                : showCameraMonitor
                  ? "Camera Monitor"
                  : undefined
            }
            tabIndex={-1}
            className={cn(
              "size-full",
              showFramingOverlay ? "object-contain" : "object-cover",
              mirrorCamera && "scale-x-[-1]",
            )}
          />

          {showFramingOverlay && (
            <FramingSilhouette
              profile={framing.profile}
              aspectRatio={framingFrameSize.aspectRatio}
              lockInProgress={framing.lockInProgress}
            />
          )}
        </div>

        {showFramingOverlay && (
          <>
            <div className="pointer-events-none absolute inset-x-0 top-4 z-10 flex justify-center px-4 sm:top-6">
              <div
                role="status"
                aria-live="polite"
                className="border border-accent/40 bg-[#09090d]/80 px-5 py-2 text-center shadow-[0_0_20px_rgba(34,211,238,0.18)] backdrop-blur-md"
              >
                <p className="font-mono text-[10px] text-white/60 uppercase tracking-[0.22em]">
                  Body Framing
                </p>
                <p className="mt-0.5 font-extrabold text-accent text-sm uppercase tracking-[0.16em] sm:text-base">
                  {framing.hint}
                </p>
              </div>
            </div>

            <div className="pointer-events-none absolute inset-x-0 bottom-6 z-10 flex flex-col items-center gap-3 px-4 sm:bottom-8">
              <p className="font-mono text-white/75 text-xs uppercase tracking-[0.2em] sm:text-sm">
                Press ESC to cancel
              </p>
              <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-3">
                <Button
                  type="button"
                  variant="ghost"
                  size="default"
                  onClick={onCancelFraming}
                  className="h-9 rounded-none border border-white/20 bg-[#09090d]/75 px-4 font-mono text-white/90 text-xs uppercase tracking-wider backdrop-blur-md hover:border-accent/60 hover:bg-accent/15 hover:text-white"
                >
                  <X />
                  <span>Cancel</span>
                </Button>
                <Button
                  type="button"
                  size="default"
                  onClick={onSkipFraming}
                  className="h-9 rounded-none border border-accent/55 bg-[#141633]/85 px-5 font-mono text-foreground text-xs uppercase tracking-wider shadow-[0_0_20px_rgba(34,211,238,0.2)] backdrop-blur-md hover:border-accent hover:bg-accent/20"
                >
                  <SkipForward />
                  <span>Skip</span>
                </Button>
              </div>
            </div>
          </>
        )}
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
