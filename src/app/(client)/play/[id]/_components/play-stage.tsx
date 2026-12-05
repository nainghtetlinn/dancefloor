"use client";

import { SettingsModal } from "@/app/(client)/_components/settings-modal";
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
        onPause={stage.handlePause}
        onOpenSettings={stage.handleOpenSettings}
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
        <>
          <MenuDialog
            open={stage.showMenuDialog}
            title={track.title}
            artist={track.artist}
            onResume={stage.handleResume}
            onRestart={stage.handleRestart}
            onOpenSettings={stage.handleOpenSettings}
          />
          <SettingsModal
            open={stage.showSettingsModal}
            onOpenChange={(open) => {
              if (open) {
                stage.handleOpenSettings();
              } else {
                stage.handleCloseSettings();
              }
            }}
          />
        </>
      )}
    </div>
  );
}
