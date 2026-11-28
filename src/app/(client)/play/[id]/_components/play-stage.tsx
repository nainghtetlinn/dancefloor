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

  return (
    <div className="relative flex h-dvh w-full flex-col overflow-hidden">
      <PlayHud
        title={track.title}
        artist={track.artist}
        waveformContainerRef={stage.waveformContainerRef}
        audioReady={stage.audioReady}
        audioError={stage.audioError}
        waveformDisabled={stage.showCountdownOverlay}
        showPauseButton={stage.showPauseButton}
        onPause={stage.handlePause}
      />

      <StageCanvas
        stageContainerRef={stage.stageContainerRef}
        canvasRef={stage.canvasRef}
        title={track.title}
        showPrePlayOverlay={stage.showPrePlayOverlay}
        onStart={stage.handleStart}
      />

      <StageOverlays
        title={track.title}
        artist={track.artist}
        isLoading={stage.isLoading}
        choreographyLoading={stage.choreographyLoading}
        stageError={stage.stageError}
        showCountdownOverlay={stage.showCountdownOverlay}
        countdownValue={stage.countdownValue}
        showCompleteOverlay={stage.showCompleteOverlay}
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
