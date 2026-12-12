"use client";

import { ArrowLeft, ListMusic, RotateCcw, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { PoseJudgment } from "@/app/(client)/_lib/pose-comparison";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  POSE_JUDGMENT_TIERS,
  type TrackScoreSummary,
} from "../_lib/play-stage-scoring";
import {
  resolveStageLoadingMessage,
  type StageLoadingInputs,
} from "../_lib/play-stage-session";
import { StageLoadingOverlay } from "./stage-loading-overlay";

const MIN_STAGE_MESSAGE_MS = 500;

function StabilizedStageLoadingOverlay({
  choreographyLoading,
  videoReady,
  modelSetupSettled,
  cameraSetupSettled,
  progress,
}: StageLoadingInputs & { progress?: number | null }) {
  const targetMessage = resolveStageLoadingMessage({
    choreographyLoading,
    videoReady,
    modelSetupSettled,
    cameraSetupSettled,
  });
  const [displayedMessage, setDisplayedMessage] = useState(targetMessage);
  const shownAtRef = useRef(0);

  useEffect(() => {
    shownAtRef.current = Date.now();
  }, []);

  useEffect(() => {
    if (displayedMessage === targetMessage) return;

    const elapsed = Date.now() - shownAtRef.current;
    const remaining = MIN_STAGE_MESSAGE_MS - elapsed;

    if (remaining <= 0) {
      shownAtRef.current = Date.now();
      setDisplayedMessage(targetMessage);
      return;
    }

    const timer = window.setTimeout(() => {
      shownAtRef.current = Date.now();
      setDisplayedMessage(targetMessage);
    }, remaining);

    return () => window.clearTimeout(timer);
  }, [displayedMessage, targetMessage]);

  return <StageLoadingOverlay message={displayedMessage} progress={progress} />;
}

const JUDGMENT_TIER_STYLES: Record<PoseJudgment, string> = {
  "Perfect!": "border-cyan-400/40 bg-cyan-500/10 text-cyan-300",
  "Nice!": "border-fuchsia-400/40 bg-fuchsia-500/10 text-fuchsia-200",
  "Good!": "border-green-400/40 bg-green-500/10 text-green-300",
  "Okay!": "border-amber-400/40 bg-amber-500/10 text-amber-200",
  "Miss!": "border-rose-400/40 bg-rose-500/10 text-rose-300",
};

interface StageOverlaysProps {
  title: string;
  artist: string;
  isLoading: boolean;
  choreographyLoading: boolean;
  videoLoading: boolean;
  videoProgress: number | null;
  videoReady: boolean;
  modelSetupSettled: boolean;
  cameraSetupSettled: boolean;
  stageError: string | null;
  showCountdownOverlay: boolean;
  countdownValue: number;
  showCompleteOverlay: boolean;
  trackSummary: TrackScoreSummary | null;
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
  videoLoading,
  videoProgress,
  videoReady,
  modelSetupSettled,
  cameraSetupSettled,
  stageError,
  showCountdownOverlay,
  countdownValue,
  showCompleteOverlay,
  trackSummary,
  onRetry,
  onReplay,
  onCancelCountdown,
}: StageOverlaysProps) {
  return (
    <>
      {isLoading && (
        <StabilizedStageLoadingOverlay
          choreographyLoading={choreographyLoading}
          videoReady={videoReady}
          modelSetupSettled={modelSetupSettled}
          cameraSetupSettled={cameraSetupSettled}
          progress={videoLoading ? videoProgress : null}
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
          className="fixed inset-0 z-30 flex flex-col items-center justify-center gap-6 bg-[#09090d]/65 p-6 text-center backdrop-blur-sm"
        >
          <p className="font-mono font-semibold text-accent text-sm uppercase tracking-[0.28em] sm:text-base">
            Get Ready
          </p>

          <span
            key={countdownValue}
            className="select-none font-black text-[7.5rem] text-white tabular-nums leading-none sm:text-[10.5rem]"
            style={{
              textShadow:
                "0 0 32px rgba(34, 211, 238, 0.65), 0 0 64px rgba(217, 70, 239, 0.45)",
              animation: "countdown-pulse 0.9s ease-out forwards",
            }}
          >
            {countdownValue}
          </span>

          <div className="flex flex-col items-center gap-3">
            <p className="font-mono text-white/75 text-xs uppercase tracking-[0.2em] sm:text-sm">
              Press ESC to cancel
            </p>
            <Button
              type="button"
              variant="ghost"
              size="default"
              onClick={onCancelCountdown}
              className="h-9 rounded-none border border-white/20 bg-white/[0.05] px-4 font-mono text-white/90 text-xs uppercase tracking-wider hover:border-accent/60 hover:bg-accent/15 hover:text-white"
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
          {trackSummary && (
            <div className="flex w-full max-w-md flex-col gap-3 border border-accent/30 bg-[#141633]/85 p-4 backdrop-blur-md">
              <div className="flex flex-col items-center gap-1 border-white/10 border-b pb-3">
                <span className="font-mono text-[11px] text-accent uppercase tracking-[0.2em]">
                  Track Score
                </span>
                <div className="flex items-baseline gap-1.5 font-mono">
                  <span className="font-black text-4xl text-white tabular-nums sm:text-5xl">
                    {trackSummary.overallScore}
                  </span>
                  <span className="text-sm text-white/60 tabular-nums">
                    / 100
                  </span>
                </div>
              </div>

              <dl className="grid grid-cols-5 gap-1.5 font-mono">
                {POSE_JUDGMENT_TIERS.map((tier) => (
                  <div
                    key={tier}
                    className={cn(
                      "flex flex-col items-center justify-center gap-1 border px-1 py-2",
                      JUDGMENT_TIER_STYLES[tier],
                    )}
                  >
                    <dt className="text-[10px] uppercase tracking-wider">
                      {tier}
                    </dt>
                    <dd className="font-bold text-base text-white tabular-nums">
                      {trackSummary.judgmentCounts[tier]}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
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
