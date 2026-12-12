"use client";

import { CueLane } from "@/components/cue-lane";
import type { PublishedTrack } from "@/schemas/track";
import { usePlayStage } from "../_hooks/use-play-stage";
import { MenuDialog } from "./menu-dialog";
import { PlayHud } from "./play-hud";
import { StageCanvas } from "./stage-canvas";
import { StageOverlays } from "./stage-overlays";
import { StageRoomBackdrop } from "./stage-room-backdrop";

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
      <StageRoomBackdrop
        mode={stage.atmosphereMode}
        sampleAudioFrequencyData={stage.sampleAudioFrequencyData}
      />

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
        framingBoundsRef={stage.framingBoundsRef}
        stageSize={stage.stageSize}
        framingFrameSize={stage.framingFrameSize}
        trackVideoRef={stage.trackVideoRef}
        trackVideoUrl={stage.trackVideoUrl}
        cameraVideoRef={stage.cameraVideoRef}
        framingProfile={stage.framingProfile}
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
        showFramingOverlay={stage.showFramingOverlay}
        cameraMode={stage.cameraMode}
        cameraReadiness={stage.cameraReadiness}
        moveNetReadiness={stage.moveNetReadiness}
        retryAction={stage.retryAction}
        isRetryingSetup={stage.isRetryingSetup}
        onStart={stage.handleStart}
        onCancelFraming={stage.handleCancelFraming}
        onSkipFraming={stage.handleSkipFraming}
        onRetrySetup={stage.handleRetrySetup}
      />

      <StageOverlays
        title={track.title}
        artist={track.artist}
        isLoading={stage.isLoading}
        choreographyLoading={stage.choreographyLoading}
        videoLoading={stage.videoLoading}
        videoProgress={stage.videoProgress}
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
