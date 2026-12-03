"use client";

import { Camera, CameraOff, Loader2, Play, RefreshCw } from "lucide-react";
import type { RefObject } from "react";
import { Button } from "@/components/ui/button";
import { cn, formatDuration } from "@/lib/utils";
import {
  getCameraStatusLabel,
  type PlayStageCameraMode,
} from "../_lib/play-stage-session";

const STAGE_TELEMETRY_CLASS =
  "pointer-events-none absolute top-1 z-10 select-none font-mono text-white/45 text-xs uppercase tabular-nums tracking-[0.10em] sm:top-1.5";

interface StageCanvasProps {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  title: string;
  currentTime: number;
  duration: number;
  showScore: boolean;
  runningScore: number | null;
  showPrePlayOverlay: boolean;
  cameraMode: PlayStageCameraMode;
  isRetryingCamera: boolean;
  onStart: () => void;
  onRetryCamera: () => void;
}

/**
 * Remaining-viewport Play Stage container with absolute telemetry readouts,
 * centered 4:3 skeleton-only Main Stage canvas, floating Pre-Play start button,
 * and compact camera status / Practice Mode retry control.
 */
export function StageCanvas({
  canvasRef,
  title,
  currentTime,
  duration,
  showScore,
  runningScore,
  showPrePlayOverlay,
  cameraMode,
  isRetryingCamera,
  onStart,
  onRetryCamera,
}: StageCanvasProps) {
  return (
    <div className="relative flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden pb-4 [container-type:size] sm:pb-6">
      <output
        aria-label="Track timestamp"
        className={cn(STAGE_TELEMETRY_CLASS, "left-4 sm:left-6")}
      >
        {formatDuration(currentTime)} / {formatDuration(duration)}
      </output>

      {showScore && (
        <output
          aria-label="Running Pose Score"
          className={cn(STAGE_TELEMETRY_CLASS, "right-4 sm:right-6")}
        >
          {runningScore !== null ? `${runningScore} / 100` : "0 / 100"}
        </output>
      )}

      <div className="relative aspect-[4/3] max-h-full w-[min(100cqw,calc(100cqh*4/3))] max-w-full">
        <canvas
          ref={canvasRef}
          aria-label={`${title} choreography stage`}
          className="block size-full"
        />
      </div>

      {showPrePlayOverlay && (
        <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 px-4">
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
            <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2.5 border border-white/15 bg-[#141633]/80 px-3 py-1.5 backdrop-blur-md">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.14em]",
                  cameraMode === "ready" ? "text-accent" : "text-amber-300",
                )}
              >
                {cameraMode === "ready" ? (
                  <Camera className="size-3.5" aria-hidden="true" />
                ) : (
                  <CameraOff className="size-3.5" aria-hidden="true" />
                )}
                <span>{getCameraStatusLabel(cameraMode)}</span>
              </span>

              {cameraMode !== "ready" && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isRetryingCamera}
                  onClick={onRetryCamera}
                  className="h-7 rounded-none border-accent/45 bg-accent/10 px-2.5 font-mono text-[11px] text-foreground uppercase tracking-wider hover:border-accent hover:bg-accent/20"
                >
                  {isRetryingCamera ? (
                    <>
                      <Loader2 className="size-3 animate-spin" />
                      <span>Enabling...</span>
                    </>
                  ) : (
                    <>
                      <RefreshCw className="size-3" />
                      <span>Enable Camera</span>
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
