"use client";

import type { PublishedTrack } from "@/schemas/track";
import { usePlayStage } from "../_hooks/use-play-stage";
import { MenuDialog } from "./menu-dialog";
import { PlayHud } from "./play-hud";
import { StageCanvas } from "./stage-canvas";
import { StageOverlays } from "./stage-overlays";

interface PlayStageProps {
  track: PublishedTrack;
}

/**
 * Full-viewport Play Stage layout composing the overlaid two-row HUD
 * (Back, title/artist, Menu, timestamp, score), full-viewport stage canvas,
 * full-viewport overlays, and Menu dialog.
 */
export function PlayStage({ track }: PlayStageProps) {
  const stage = usePlayStage(track);
  const isCameraScoringActive = stage.cameraMode === "ready";

  return (
    <div className="relative h-dvh w-full overflow-hidden pb-4 sm:pb-6">
      <video
        ref={stage.videoRef}
        autoPlay
        playsInline
        muted
        aria-hidden="true"
        tabIndex={-1}
        className="pointer-events-none absolute top-0 left-0 size-px opacity-0"
      />

      <PlayHud
        title={track.title}
        artist={track.artist}
        isGameStarted={stage.isGameStarted}
        currentTime={stage.currentTime}
        duration={stage.duration}
        showScore={isCameraScoringActive}
        runningScore={stage.runningScore}
        onOpenMenu={stage.handleOpenMenu}
      />

      <StageCanvas
        stageContainerRef={stage.stageContainerRef}
        canvasRef={stage.canvasRef}
        title={track.title}
        showPrePlayOverlay={stage.showPrePlayOverlay}
        cameraMode={stage.cameraMode}
        isRetryingCamera={stage.isRetryingCamera}
        onStart={stage.handleStart}
        onRetryCamera={stage.handleRetryCamera}
      />

      <StageOverlays
        title={track.title}
        artist={track.artist}
        isLoading={stage.isLoading}
        choreographyLoading={stage.choreographyLoading}
        audioReady={stage.audioReady}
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
          isPaused={stage.isGamePaused}
          title={track.title}
          artist={track.artist}
          musicVolume={stage.musicVolume}
          muted={stage.muted}
          onClose={stage.handleCloseMenu}
          onResume={stage.handleResume}
          onRestart={stage.handleReplay}
          onToggleMuted={stage.handleToggleMuted}
          onVolumeChange={stage.handleVolumeChange}
        />
      )}
    </div>
  );
}
