"use client";

import type { PublishedTrack } from "@/schemas/track";
import { usePlayStage } from "../_hooks/use-play-stage";
import { CueLane } from "./cue-lane";
import { MenuDialog } from "./menu-dialog";
import { PlayHud } from "./play-hud";
import { StageCanvas } from "./stage-canvas";
import { StageOverlays } from "./stage-overlays";

interface PlayStageProps {
  track: PublishedTrack;
}

/**
 * Full-viewport Play Stage layout composing the single-row top HUD
 * (Back, title/artist, Menu/Pause), remaining-height stage container with
 * absolute telemetry and 4:3 Main Stage canvas, overlays, and Menu dialog.
 */
export function PlayStage({ track }: PlayStageProps) {
  const stage = usePlayStage(track);
  const isCameraScoringActive = stage.cameraMode === "ready";

  return (
    <div className="relative flex h-dvh w-full flex-col overflow-hidden">
      <PlayHud
        title={track.title}
        artist={track.artist}
        isGameStarted={stage.isGameStarted}
        onOpenMenu={stage.handleOpenMenu}
      />

      <StageCanvas
        canvasRef={stage.canvasRef}
        videoRef={stage.videoRef}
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
          onRestart={stage.handleRestart}
          onToggleMuted={stage.handleToggleMuted}
          onVolumeChange={stage.handleVolumeChange}
        />
      )}
    </div>
  );
}
