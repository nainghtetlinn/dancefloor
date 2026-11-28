"use client";

import { Pause } from "lucide-react";
import { Button } from "@/components/ui/button";

interface PlayHudProps {
  title: string;
  artist: string;
  showPauseButton: boolean;
  onPause: () => void;
}

/**
 * Compact borderless top HUD with Track title/artist on the left and Pause button on the right.
 */
export function PlayHud({
  title,
  artist,
  showPauseButton,
  onPause,
}: PlayHudProps) {
  return (
    <header className="flex shrink-0 items-start justify-between gap-4 px-4 pt-3 pb-1 sm:px-6 sm:pt-4">
      <div className="min-w-0">
        <h1
          id="play-track-title"
          className="truncate font-bold text-foreground text-sm uppercase tracking-[0.08em] sm:text-base"
        >
          {title}
        </h1>
        <p className="truncate text-muted-foreground text-xs">{artist}</p>
      </div>

      <div className="flex h-9 shrink-0 items-center">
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
