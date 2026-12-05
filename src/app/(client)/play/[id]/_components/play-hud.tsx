"use client";

import { ChevronLeft, Pause, Settings } from "lucide-react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface PlayHudProps {
  title: string;
  artist: string;
  isGameStarted: boolean;
  onPause: () => void;
  onOpenSettings: () => void;
}

/**
 * Single-row Play Stage header containing Back navigation,
 * truncating Track title/Artist, and the Pause/Settings controls.
 */
export function PlayHud({
  title,
  artist,
  isGameStarted,
  onPause,
  onOpenSettings,
}: PlayHudProps) {
  return (
    <header className="relative z-20 flex shrink-0 items-center justify-between gap-4 px-4 pt-3 pb-2 sm:px-6 sm:pt-4 sm:pb-3">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <Link
          href="/tracks"
          aria-label="Back to Tracks"
          className={cn(
            buttonVariants({ variant: "ghost", size: "icon" }),
            "shrink-0",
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

      <div className="flex shrink-0 items-center gap-1">
        {isGameStarted && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onPause}
            aria-label="Pause"
          >
            <Pause />
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onOpenSettings}
          aria-label="Settings"
        >
          <Settings />
        </Button>
      </div>
    </header>
  );
}
