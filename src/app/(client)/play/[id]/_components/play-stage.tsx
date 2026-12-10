"use client";

import { CueLane } from "@/components/cue-lane";
import { cn } from "@/lib/utils";
import type { PublishedTrack } from "@/schemas/track";
import { usePlayStage } from "../_hooks/use-play-stage";
import { MenuDialog } from "./menu-dialog";
import { PlayHud } from "./play-hud";
import { StageCanvas } from "./stage-canvas";
import { StageOverlays } from "./stage-overlays";

const STAGE_LIGHTING_BEAMS = [
  {
    side: "cyan",
    positionClass: "-left-[8%] -rotate-[18deg] sm:left-[2%] sm:-rotate-[24deg]",
    rgb: "34, 211, 238",
    delay: undefined,
  },
  {
    side: "magenta",
    positionClass: "-right-[8%] rotate-[18deg] sm:right-[2%] sm:rotate-[24deg]",
    rgb: "217, 70, 239",
    delay: "0.4s",
  },
] as const;

const BEAM_MASK_STYLE = {
  clipPath: "polygon(38% 0%, 62% 0%, 100% 100%, 0% 100%)",
  maskImage:
    "linear-gradient(90deg, transparent 0%, black 26%, black 74%, transparent 100%)",
  WebkitMaskImage:
    "linear-gradient(90deg, transparent 0%, black 26%, black 74%, transparent 100%)",
} as const;

interface PlayStageProps {
  track: PublishedTrack;
}

/**
 * Full-viewport Play Stage layout composing the single-row top HUD
 * (Back, title/artist, Menu/Pause), remaining-height stage container with
 * natural-aspect WebGL chroma-keyed Main Stage canvas, overlays, and Menu dialog.
 */
export function PlayStage({ track }: PlayStageProps) {
  const stage = usePlayStage(track);
  const isCameraScoringActive = stage.cameraMode === "ready";

  return (
    <div className="relative flex h-dvh w-full flex-col overflow-hidden">
      {/* Pure-CSS Stage Lighting beams originating from the top of the viewport */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
      >
        {STAGE_LIGHTING_BEAMS.map((beam) => (
          <div
            key={beam.side}
            className={cn(
              "absolute -top-[8%] h-[108%] w-[62%] origin-top sm:w-[46%]",
              beam.positionClass,
            )}
          >
            <div
              className={cn(
                "size-full motion-reduce:animate-none",
                stage.atmosphereMode === "playing"
                  ? "animate-[stage-beam-playing_1.6s_ease-in-out_infinite]"
                  : "animate-[stage-beam-idle_5.5s_ease-in-out_infinite]",
              )}
              style={{
                ...BEAM_MASK_STYLE,
                animationDelay: beam.delay,
                background: `linear-gradient(180deg, rgba(${beam.rgb}, 0.22) 0%, rgba(${beam.rgb}, 0.08) 54%, transparent 92%)`,
              }}
            />
          </div>
        ))}
      </div>

      <PlayHud
        title={track.title}
        artist={track.artist}
        isPlaying={stage.isPlaying}
        isMenuDisabled={stage.isMenuDisabled}
        onOpenMenu={stage.handleOpenMenu}
      />

      <StageCanvas
        canvasRef={stage.canvasRef}
        stageBoundsRef={stage.stageBoundsRef}
        stageSize={stage.stageSize}
        trackVideoRef={stage.trackVideoRef}
        trackVideoUrl={stage.trackVideoUrl}
        cameraVideoRef={stage.cameraVideoRef}
        title={track.title}
        currentTime={stage.currentTime}
        duration={stage.duration}
        showScore={isCameraScoringActive}
        runningScore={stage.runningScore}
        activePopups={isCameraScoringActive ? stage.activePopups : []}
        cueLane={
          stage.showCueLane ? (
            <CueLane
              activeCues={stage.activeCues}
              cueRunKey={stage.cueRunKey}
              videoAspectRatio={stage.stageSize.aspectRatio}
              isPlaying={stage.isCuePlaying}
              getPlaybackTime={stage.getPlaybackTime}
              registerCueSync={stage.registerCueSync}
              registerHitZonePulse={stage.registerHitZonePulse}
            />
          ) : null
        }
        atmosphereMode={stage.atmosphereMode}
        showCameraMonitor={stage.showCameraMonitor}
        mirrorCamera={stage.mirrorCamera}
        showPrePlayOverlay={stage.showPrePlayOverlay}
        cameraMode={stage.cameraMode}
        cameraReadiness={stage.cameraReadiness}
        moveNetReadiness={stage.moveNetReadiness}
        retryAction={stage.retryAction}
        isRetryingSetup={stage.isRetryingSetup}
        onStart={stage.handleStart}
        onRetrySetup={stage.handleRetrySetup}
      />

      <StageOverlays
        title={track.title}
        artist={track.artist}
        isLoading={stage.isLoading}
        choreographyLoading={stage.choreographyLoading}
        videoReady={stage.videoReady}
        modelSetupSettled={stage.modelSetupSettled}
        cameraSetupSettled={stage.cameraSetupSettled}
        stageError={stage.stageError}
        showCountdownOverlay={stage.showCountdownOverlay}
        countdownValue={stage.countdownValue}
        showCompleteOverlay={stage.showCompleteOverlay}
        trackSummary={isCameraScoringActive ? stage.trackSummary : null}
        onRetry={stage.handleRetry}
        onReplay={stage.handleReplay}
        onCancelCountdown={stage.handleCancelCountdown}
      />

      {!stage.isLoading && (
        <MenuDialog
          open={stage.showMenuDialog}
          isPaused={stage.isMenuPaused}
          title={track.title}
          artist={track.artist}
          onClose={stage.handleCloseMenu}
          onResume={stage.handleResume}
          onRestart={stage.handleRestart}
        />
      )}
    </div>
  );
}
