"use client";

import { ArrowLeft, ListMusic, RotateCcw, X } from "lucide-react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { StageLoadingOverlay } from "./stage-loading-overlay";

interface StageOverlaysProps {
  title: string;
  artist: string;
  isLoading: boolean;
  choreographyLoading: boolean;
  audioReady: boolean;
  stageError: string | null;
  showCountdownOverlay: boolean;
  countdownValue: number;
  showCompleteOverlay: boolean;
  onRetry: () => void;
  onReplay: () => void;
  onCancelCountdown: () => void;
}

/**
 * Full-viewport Play Stage overlays for preparation loading, errors,
 * 3-second start/resume countdown, and Track completion.
 */
export function StageOverlays({
  title,
  artist,
  isLoading,
  choreographyLoading,
  audioReady,
  stageError,
  showCountdownOverlay,
  countdownValue,
  showCompleteOverlay,
  onRetry,
  onReplay,
  onCancelCountdown,
}: StageOverlaysProps) {
  return (
    <>
      {isLoading && (
        <StageLoadingOverlay
          message={
            choreographyLoading
              ? "Loading Choreography..."
              : !audioReady
                ? "Preparing Audio Stage..."
                : "Preparing Camera & Pose Model..."
          }
        />
      )}

      {stageError && (
        <div
          role="alert"
          className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-4 bg-[#09090d]/85 p-6 text-center backdrop-blur-sm"
        >
          <p className="font-mono text-destructive text-xs uppercase tracking-[0.2em]">
            Stage Load Failed
          </p>
          <p className="max-w-md text-muted-foreground text-sm">{stageError}</p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Button
              type="button"
              onClick={onRetry}
              className="rounded-none font-mono text-xs uppercase tracking-wider"
            >
              Retry
            </Button>
            <Link
              href="/tracks"
              className="inline-flex h-9 items-center justify-center gap-2 rounded-none border border-white/20 bg-white/[0.04] px-4 font-mono text-foreground text-xs uppercase tracking-wider transition-colors hover:border-accent/60 hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <ArrowLeft />
              <span>Back to Tracks</span>
            </Link>
          </div>
        </div>
      )}

      {showCountdownOverlay && (
        <div
          role="status"
          aria-live="assertive"
          aria-label={`Starting in ${countdownValue}`}
          className="fixed inset-0 z-30 flex flex-col items-center justify-center gap-4 bg-[#09090d]/55 p-6 text-center backdrop-blur-[2px]"
        >
          <p className="font-mono text-accent text-xs uppercase tracking-[0.24em]">
            Get Ready
          </p>
          <span
            key={countdownValue}
            className="select-none font-black text-7xl text-white tabular-nums sm:text-8xl"
            style={{
              textShadow:
                "0 0 28px rgba(34, 211, 238, 0.55), 0 0 56px rgba(217, 70, 239, 0.35)",
              animation: "countdown-pulse 0.9s ease-out forwards",
            }}
          >
            {countdownValue}
          </span>
          <div className="flex flex-col items-center gap-2">
            <p className="font-mono text-[11px] text-white/65 uppercase tracking-[0.18em]">
              Press ESC to cancel
            </p>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onCancelCountdown}
              className="h-8 rounded-none border border-white/15 bg-white/[0.04] px-3 font-mono text-[11px] text-white/80 uppercase tracking-wider hover:border-white/30 hover:bg-white/10 hover:text-white"
            >
              <X />
              <span>Cancel</span>
            </Button>
          </div>
        </div>
      )}

      {showCompleteOverlay && (
        <div
          role="dialog"
          aria-labelledby="track-complete-title"
          className="fixed inset-0 z-30 flex flex-col items-center justify-center gap-4 bg-[#09090d]/82 p-6 text-center backdrop-blur-sm"
        >
          <h2
            id="track-complete-title"
            className="font-extrabold text-2xl text-foreground uppercase tracking-[0.14em] drop-shadow-[0_0_18px_rgba(34,211,238,0.45)] sm:text-4xl"
          >
            TRACK COMPLETE!
          </h2>
          <p className="max-w-md truncate text-muted-foreground text-sm">
            {title} &mdash; {artist}
          </p>
          <div className="mt-1 flex flex-wrap items-center justify-center gap-3">
            <Button
              type="button"
              size={"lg"}
              onClick={onReplay}
              className="rounded-none font-mono text-xs uppercase tracking-wider"
            >
              <RotateCcw />
              <span>Replay</span>
            </Button>
            <Link
              href="/tracks"
              className={cn(buttonVariants({ variant: "outline", size: "lg" }))}
            >
              <ListMusic />
              Browse Tracks
            </Link>
          </div>
        </div>
      )}
    </>
  );
}
