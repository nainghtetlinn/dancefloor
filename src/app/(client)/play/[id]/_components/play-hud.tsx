"use client";

import { ChevronLeft, Menu, Pause } from "lucide-react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn, formatDuration } from "@/lib/utils";

const HUD_TELEMETRY_CLASS =
  "select-none font-mono text-white/45 text-xs uppercase tabular-nums tracking-[0.10em]";

interface PlayHudProps {
  title: string;
  artist: string;
  isGameStarted: boolean;
  currentTime: number;
  duration: number;
  showScore: boolean;
  runningScore: number | null;
  onOpenMenu: () => void;
}

/**
 * Overlaid two-row Play HUD positioned at the top of the full-screen Play Stage:
 * upper row with Back link, truncating Track title/Artist, and Menu/Pause button;
 * lower row with Track timestamp on the left and conditional running Pose Score on the right.
 */
export function PlayHud({
  title,
  artist,
  isGameStarted,
  currentTime,
  duration,
  showScore,
  runningScore,
  onOpenMenu,
}: PlayHudProps) {
  return (
    <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-col gap-2 px-4 pt-3 sm:px-6 sm:pt-4">
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <Link
            href="/tracks"
            aria-label="Back to Tracks"
            className={cn(
              buttonVariants({ variant: "outline", size: "icon" }),
              "pointer-events-auto shrink-0",
            )}
          >
            <ChevronLeft />
          </Link>

          <div className="min-w-0">
            <h1
              id="play-track-title"
              className="truncate font-bold text-foreground text-sm uppercase tracking-[0.08em] sm:text-base"
            >
              {title}
            </h1>
            <p className="truncate text-muted-foreground text-xs">{artist}</p>
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={onOpenMenu}
          aria-label={isGameStarted ? "Pause" : "Open menu"}
          className="pointer-events-auto shrink-0 rounded-none border-white/15 bg-[#141633]/60 font-mono text-xs uppercase tracking-wider backdrop-blur-sm hover:border-accent/60 hover:bg-accent/10"
        >
          {isGameStarted ? <Pause /> : <Menu />}
        </Button>
      </div>

      <div className="flex items-center justify-between gap-4">
        <output aria-label="Track timestamp" className={HUD_TELEMETRY_CLASS}>
          {formatDuration(currentTime)} / {formatDuration(duration)}
        </output>

        {showScore && (
          <output
            aria-label="Running Pose Score"
            className={HUD_TELEMETRY_CLASS}
          >
            {runningScore !== null ? `${runningScore} / 100` : "0 / 100"}
          </output>
        )}
      </div>
    </header>
  );
}
