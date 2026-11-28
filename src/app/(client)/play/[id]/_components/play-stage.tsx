"use client";

import { Skeleton } from "@/components/ui/skeleton";
import type { PublishedTrack } from "@/schemas/track";
import { usePlayStage } from "../_hooks/use-play-stage";
import { PauseDialog } from "./pause-dialog";
import { PlayHud } from "./play-hud";
import { StageCanvas } from "./stage-canvas";

interface PlayStageProps {
  track: PublishedTrack;
}

/**
 * Full-viewport Play Stage layout composing the compact HUD, transparent stage canvas,
 * interactive bottom waveform, and Pause dialog.
 */
export function PlayStage({ track }: PlayStageProps) {
  const stage = usePlayStage(track);

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden">
      <PlayHud
        title={track.title}
        artist={track.artist}
        showPauseButton={stage.showPauseButton}
        onPause={stage.handlePause}
      />

      <StageCanvas
        stageContainerRef={stage.stageContainerRef}
        canvasRef={stage.canvasRef}
        title={track.title}
        artist={track.artist}
        isLoading={stage.isLoading}
        choreographyLoading={stage.choreographyLoading}
        stageError={stage.stageError}
        showPrePlayOverlay={stage.showPrePlayOverlay}
        showCompleteOverlay={stage.showCompleteOverlay}
        onRetry={stage.handleRetry}
        onStart={stage.handleStart}
        onReplay={stage.handleReplay}
      />

      {/* Bottom Interactive Waveform Only */}
      <section
        aria-label="Track waveform"
        className="w-full shrink-0 px-4 pt-1 pb-3 sm:px-6 sm:pb-4"
      >
        <div className="relative h-16 w-full">
          <div ref={stage.waveformContainerRef} className="w-full" />
          {!stage.audioReady && !stage.audioError && (
            <Skeleton className="absolute inset-0 h-full w-full rounded-none bg-white/10" />
          )}
        </div>
      </section>

      <PauseDialog
        open={stage.showPauseDialog}
        title={track.title}
        artist={track.artist}
        musicVolume={stage.musicVolume}
        muted={stage.muted}
        playerMirror={stage.playerMirror}
        onResume={stage.handleResume}
        onRestart={stage.handleReplay}
        onToggleMirror={stage.handleToggleMirror}
        onToggleMuted={stage.handleToggleMuted}
        onVolumeChange={stage.handleVolumeChange}
      />
    </div>
  );
}
