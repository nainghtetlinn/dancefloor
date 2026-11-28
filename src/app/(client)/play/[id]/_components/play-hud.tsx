"use client";

import { Pause } from "lucide-react";
import type { RefObject } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

interface PlayHudProps {
  title: string;
  artist: string;
  waveformContainerRef: RefObject<HTMLDivElement | null>;
  audioReady: boolean;
  audioError: string | null;
  waveformDisabled?: boolean;
  showScore: boolean;
  runningScore: number | null;
  showPauseButton: boolean;
  onPause: () => void;
}

/**
 * Compact top HUD with Track title/artist on the left, interactive waveform in the center,
 * and live running Pose Score + Pause button on the right (wrapping cleanly on narrow screens).
 */
export function PlayHud({
  title,
  artist,
  waveformContainerRef,
  audioReady,
  audioError,
  waveformDisabled = false,
  showScore,
  runningScore,
  showPauseButton,
  onPause,
}: PlayHudProps) {
  return (
    <header className="grid shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 pt-3 pb-2 sm:grid-cols-[minmax(0,1fr)_minmax(16rem,36rem)_minmax(0,1fr)] sm:px-6 sm:pt-4">
      <div className="min-w-0">
        <h1
          id="play-track-title"
          className="truncate font-bold text-foreground text-sm uppercase tracking-[0.08em] sm:text-base"
        >
          {title}
        </h1>
        <p className="truncate text-muted-foreground text-xs">{artist}</p>
      </div>

      <section
        aria-label="Track waveform"
        className={cn(
          "col-span-2 w-full sm:col-span-1 sm:col-start-2 sm:row-start-1",
          waveformDisabled && "pointer-events-none opacity-60",
        )}
      >
        <div className="relative h-11 w-full">
          <div ref={waveformContainerRef} className="w-full" />
          {!audioReady && !audioError && (
            <Skeleton className="absolute inset-0 h-full w-full rounded-none bg-white/10" />
          )}
        </div>
      </section>

      <div className="col-start-2 row-start-1 flex h-9 shrink-0 items-center gap-2.5 justify-self-end sm:col-start-3">
        {showScore && (
          <output
            aria-label="Running Pose Score"
            className="flex h-9 items-center gap-2 border border-accent/30 bg-[#141633]/75 px-3 font-mono backdrop-blur-sm"
          >
            <span className="hidden text-[10px] text-accent uppercase tracking-[0.16em] sm:inline">
              Score
            </span>
            <span className="font-bold text-foreground text-xs tabular-nums sm:text-sm">
              {runningScore !== null ? `${runningScore} / 100` : "-- / 100"}
            </span>
          </output>
        )}
        {showPauseButton && (
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={onPause}
            aria-label="Pause"
            className="rounded-none border-white/15 bg-[#141633]/60 font-mono text-xs uppercase tracking-wider backdrop-blur-sm hover:border-accent/60 hover:bg-accent/10"
          >
            <Pause />
          </Button>
        )}
      </div>
    </header>
  );
}
