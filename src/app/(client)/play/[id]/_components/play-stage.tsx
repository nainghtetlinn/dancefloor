"use client";

import type { PublishedTrack } from "@/schemas/track";
import { usePlayStage } from "../_hooks/use-play-stage";
import { PauseDialog } from "./pause-dialog";
import { PlayHud } from "./play-hud";
import { StageCanvas } from "./stage-canvas";
import { StageOverlays } from "./stage-overlays";

interface PlayStageProps {
  track: PublishedTrack;
}

/**
 * Full-viewport Play Stage layout composing the top HUD (title, top-middle waveform, Pause),
 * full-bleed transparent stage canvas, full-viewport overlays, and Pause dialog.
 */
export function PlayStage({ track }: PlayStageProps) {
  const stage = usePlayStage(track);
  const isCameraScoringActive = stage.cameraMode === "ready";

  return (
    <div className="relative flex h-dvh w-full flex-col overflow-hidden">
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
        waveformContainerRef={stage.waveformContainerRef}
        audioReady={stage.audioReady}
        audioError={stage.audioError}
        waveformDisabled={stage.showCountdownOverlay}
        showScore={isCameraScoringActive}
        runningScore={stage.runningScore}
        showPauseButton={stage.showPauseButton}
        onPause={stage.handlePause}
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
        stageError={stage.stageError}
        showCountdownOverlay={stage.showCountdownOverlay}
        countdownValue={stage.countdownValue}
        showCompleteOverlay={stage.showCompleteOverlay}
        trackSummary={isCameraScoringActive ? stage.trackSummary : null}
        onRetry={stage.handleRetry}
        onReplay={stage.handleReplay}
        onCancelCountdown={stage.handleCancelCountdown}
      />

      <PauseDialog
        open={stage.showPauseDialog}
        title={track.title}
        artist={track.artist}
        musicVolume={stage.musicVolume}
        muted={stage.muted}
        onResume={stage.handleResume}
        onRestart={stage.handleReplay}
        onToggleMuted={stage.handleToggleMuted}
        onVolumeChange={stage.handleVolumeChange}
      />
    </div>
  );
}
