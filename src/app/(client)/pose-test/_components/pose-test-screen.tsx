"use client";

import {
  Camera,
  CloudLightning,
  FlipHorizontal,
  RefreshCw,
  RotateCcw,
  X,
  Zap,
} from "lucide-react";
import { Nav } from "@/app/(client)/_components/nav";
import { StageBackdrop } from "@/app/(client)/_components/stage-backdrop";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import { usePoseTest } from "../_hooks/use-pose-test";
import { POSE_JUDGMENT_STYLES } from "../_lib/pose-test-utils";

const TOTAL_KEYPOINTS = 17;

export function PoseTestScreen() {
  const {
    previewVideoRef,
    liveVideoRef,
    capturedCanvasRef,
    liveCanvasRef,
    frameSize,
    captureStatus,
    countdown,
    capturedPhotoUrl,
    capturedKeypoints,
    capturedValidCount,
    liveScore,
    liveJudgment,
    liveValidCount,
    isPipelineReady,
    isWebcamLoading,
    webcamError,
    isModelLoading,
    modelError,
    modelVariant,
    mirrorCamera,
    threshold,
    handleVideoLoadedMetadata,
    startCaptureCountdown,
    resetCapture,
    retrySetup,
    setModelVariant,
    setMirrorCamera,
    setThreshold,
  } = usePoseTest();

  const aspectRatioStyle = {
    aspectRatio: `${frameSize.width} / ${frameSize.height}`,
  };
  const setupError = webcamError || modelError;
  const isPreparing = !isPipelineReady && !setupError;
  const hasReferencePose =
    captureStatus === "captured" && capturedValidCount > 0;

  return (
    <StageBackdrop>
      <Nav />

      <main className="container mx-auto px-4 pt-24 pb-12 sm:px-6 lg:px-8 lg:pt-28">
        <header className="mb-6 flex flex-col gap-4 border-white/10 border-b pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="mb-1 flex items-center gap-2">
              <Badge
                variant="outline"
                className="rounded-none border-accent/40 bg-accent/10 font-mono text-[11px] text-accent uppercase tracking-wider"
              >
                Sandbox
              </Badge>
              <span className="font-mono text-muted-foreground text-xs">
                Isolated copy of pose-comparison.ts
              </span>
            </div>
            <h1 className="font-bold text-2xl text-foreground tracking-tight sm:text-3xl">
              Pose Comparison Test
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-4 rounded-none border border-white/10 bg-[#141633]/80 px-4 py-3 backdrop-blur-md">
            <div className="flex items-center gap-2">
              <span className="font-mono text-muted-foreground text-xs uppercase tracking-wider">
                Model
              </span>
              <ToggleGroup
                value={[modelVariant]}
                onValueChange={(value: string[]) => {
                  if (value[0]) {
                    setModelVariant(value[0] as "lightning" | "thunder");
                  }
                }}
                spacing={0}
                aria-label="MoveNet model variant"
              >
                <ToggleGroupItem value="lightning" variant="outline" size="sm">
                  <Zap />
                  Lightning
                </ToggleGroupItem>
                <ToggleGroupItem value="thunder" variant="outline" size="sm">
                  <CloudLightning />
                  Thunder
                </ToggleGroupItem>
              </ToggleGroup>
            </div>

            <div className="flex min-w-44 items-center gap-3">
              <span className="shrink-0 font-mono text-muted-foreground text-xs uppercase tracking-wider">
                Threshold {threshold.toFixed(2)}
              </span>
              <Slider
                aria-label="Confidence threshold"
                min={0.1}
                max={0.7}
                step={0.05}
                value={[threshold]}
                onValueChange={(value) => {
                  const next = Array.isArray(value) ? value[0] : value;
                  if (typeof next === "number") {
                    setThreshold(next);
                  }
                }}
                className="w-24"
              />
            </div>

            <div className="flex items-center gap-2">
              <FlipHorizontal className="size-4 text-muted-foreground" />
              <label
                htmlFor="pose-test-mirror"
                className="cursor-pointer font-mono text-muted-foreground text-xs uppercase tracking-wider"
              >
                Mirror
              </label>
              <Switch
                id="pose-test-mirror"
                checked={mirrorCamera}
                onCheckedChange={(checked: boolean) => setMirrorCamera(checked)}
              />
            </div>
          </div>
        </header>

        {setupError && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-none border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-rose-200 text-sm">
            <span>{setupError}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void retrySetup()}
            >
              <RefreshCw />
              Retry Camera & Model
            </Button>
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Left Pane: Countdown & Captured Reference Pose */}
          <section
            aria-label="Reference Pose Capture"
            className="flex flex-col overflow-hidden rounded-none border border-white/10 bg-[#141633]/80 backdrop-blur-md"
          >
            <div className="flex items-center justify-between border-white/10 border-b px-4 py-3">
              <div>
                <h2 className="font-semibold text-base text-foreground">
                  1. Reference Photo & Pose
                </h2>
                <p className="text-muted-foreground text-xs">
                  Take a 3-second countdown photo to freeze and extract target
                  keypoints.
                </p>
              </div>
              <Badge
                variant="outline"
                className="rounded-none border-white/15 font-mono text-xs"
              >
                {captureStatus === "captured"
                  ? `${capturedValidCount}/${TOTAL_KEYPOINTS} pts`
                  : captureStatus === "countdown"
                    ? `Countdown ${countdown}`
                    : captureStatus === "capturing"
                      ? "Detecting"
                      : "Preview"}
              </Badge>
            </div>

            <div
              className="relative w-full overflow-hidden bg-black/70"
              style={aspectRatioStyle}
            >
              <video
                ref={previewVideoRef}
                autoPlay
                playsInline
                muted
                className={cn(
                  "size-full object-fill",
                  mirrorCamera && "-scale-x-100",
                  captureStatus === "captured" && capturedPhotoUrl
                    ? "opacity-0"
                    : "opacity-100",
                )}
              />

              {captureStatus === "captured" && capturedPhotoUrl && (
                // biome-ignore lint/performance/noImgElement: Renders an ephemeral in-memory data URL captured from the webcam canvas
                <img
                  src={capturedPhotoUrl}
                  alt="Captured reference pose"
                  className="absolute inset-0 size-full object-fill"
                />
              )}

              <canvas
                ref={capturedCanvasRef}
                className="pointer-events-none absolute inset-0 size-full"
              />

              {captureStatus === "countdown" && (
                <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-black/50">
                  <span
                    key={countdown}
                    className="font-black text-8xl text-white drop-shadow-[0_0_24px_rgba(217,70,239,0.75)]"
                  >
                    {countdown}
                  </span>
                </div>
              )}

              {captureStatus === "capturing" && (
                <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-black/60 font-mono text-sm text-white uppercase tracking-wider">
                  Detecting pose...
                </div>
              )}

              {isPreparing && (
                <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-black/60 font-mono text-sm text-white/80">
                  {isModelLoading
                    ? `Loading MoveNet (${modelVariant})...`
                    : isWebcamLoading
                      ? "Starting camera..."
                      : "Initializing..."}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-white/10 border-t px-4 py-3">
              <div className="text-xs">
                {captureStatus === "captured" && !capturedKeypoints && (
                  <span className="text-rose-300">
                    Pose detection failed for this frame. Try retaking.
                  </span>
                )}
                {captureStatus === "captured" &&
                  capturedKeypoints &&
                  capturedValidCount === 0 && (
                    <span className="text-amber-300">
                      No keypoints above {threshold.toFixed(2)} — step into
                      frame and retake.
                    </span>
                  )}
                {captureStatus === "captured" && capturedValidCount > 0 && (
                  <span className="text-muted-foreground">
                    Reference pose locked ({capturedValidCount} valid
                    keypoints).
                  </span>
                )}
                {captureStatus === "idle" && (
                  <span className="text-muted-foreground">
                    Ready to capture your reference pose.
                  </span>
                )}
                {captureStatus === "countdown" && (
                  <span className="text-fuchsia-300">
                    Hold your pose — capturing in {countdown}...
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {captureStatus === "countdown" ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={resetCapture}
                  >
                    <X />
                    Cancel
                  </Button>
                ) : captureStatus === "captured" ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={resetCapture}
                  >
                    <RotateCcw />
                    Retake
                  </Button>
                ) : (
                  <Button
                    type="button"
                    disabled={!isPipelineReady || captureStatus === "capturing"}
                    onClick={startCaptureCountdown}
                  >
                    <Camera />
                    {captureStatus === "capturing"
                      ? "Capturing..."
                      : "Take Photo (3s)"}
                  </Button>
                )}
              </div>
            </div>
          </section>

          {/* Right Pane: Real-time Pose Detection & Pose Score */}
          <section
            aria-label="Live Pose Comparison"
            className="flex flex-col overflow-hidden rounded-none border border-white/10 bg-[#141633]/80 backdrop-blur-md"
          >
            <div className="flex items-center justify-between border-white/10 border-b px-4 py-3">
              <div>
                <h2 className="font-semibold text-base text-foreground">
                  2. Live Pose & Similarity
                </h2>
                <p className="text-muted-foreground text-xs">
                  Real-time MoveNet detection compared against your captured
                  pose.
                </p>
              </div>
              <Badge
                variant="outline"
                className="rounded-none border-cyan-400/30 font-mono text-cyan-200 text-xs"
              >
                {isPipelineReady
                  ? `Live · ${liveValidCount}/${TOTAL_KEYPOINTS} pts`
                  : "Waiting"}
              </Badge>
            </div>

            <div
              className="relative w-full overflow-hidden bg-black/70"
              style={aspectRatioStyle}
            >
              <video
                ref={liveVideoRef}
                autoPlay
                playsInline
                muted
                onLoadedMetadata={handleVideoLoadedMetadata}
                className={cn(
                  "size-full object-fill",
                  mirrorCamera && "-scale-x-100",
                )}
              />

              <canvas
                ref={liveCanvasRef}
                className="pointer-events-none absolute inset-0 size-full"
              />

              {hasReferencePose && liveScore !== null && liveJudgment && (
                <div className="pointer-events-none absolute top-3 right-3 z-10 flex items-center gap-2 rounded-none border border-white/15 bg-black/70 px-3 py-1.5 backdrop-blur-sm">
                  <span className="font-black font-mono text-2xl text-white tabular-nums">
                    {liveScore}
                  </span>
                  <span
                    className={cn(
                      "border px-2 py-0.5 font-bold text-xs uppercase tracking-wider",
                      POSE_JUDGMENT_STYLES[liveJudgment],
                    )}
                  >
                    {liveJudgment}
                  </span>
                </div>
              )}

              {isPreparing && (
                <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-black/60 font-mono text-sm text-white/80">
                  {isModelLoading
                    ? `Loading MoveNet (${modelVariant})...`
                    : isWebcamLoading
                      ? "Starting camera..."
                      : "Initializing..."}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 border-white/10 border-t px-4 py-3">
              <div>
                <p className="font-mono text-muted-foreground text-xs uppercase tracking-wider">
                  Pose Score
                </p>
                <p className="font-black font-mono text-4xl text-foreground tabular-nums">
                  {hasReferencePose && liveScore !== null ? liveScore : "--"}
                  <span className="ml-1 font-normal text-base text-muted-foreground">
                    / 100
                  </span>
                </p>
              </div>

              <div className="flex items-center gap-3">
                {hasReferencePose && liveJudgment ? (
                  <span
                    className={cn(
                      "border px-4 py-1.5 font-bold text-lg uppercase tracking-wider",
                      POSE_JUDGMENT_STYLES[liveJudgment],
                    )}
                  >
                    {liveJudgment}
                  </span>
                ) : (
                  <span className="font-mono text-muted-foreground text-xs">
                    Capture a reference photo on the left to start scoring
                  </span>
                )}
              </div>
            </div>
          </section>
        </div>
      </main>
    </StageBackdrop>
  );
}
