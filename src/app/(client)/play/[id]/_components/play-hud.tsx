"use client";

import { Menu, Pause } from "lucide-react";
import { Button } from "@/components/ui/button";

interface PlayHudProps {
  title: string;
  artist: string;
  isGameStarted: boolean;
  onOpenMenu: () => void;
}

/**
 * Compact top HUD with Track title/artist on the left and always-visible
 * Menu/Pause button on the right.
 */
export function PlayHud({
  title,
  artist,
  isGameStarted,
  onOpenMenu,
}: PlayHudProps) {
  return (
    <header className="flex shrink-0 items-center justify-between gap-4 px-4 pt-3 pb-2 sm:px-6 sm:pt-4">
      <div className="min-w-0">
        <h1
          id="play-track-title"
          className="truncate font-bold text-foreground text-sm uppercase tracking-[0.08em] sm:text-base"
        >
          {title}
        </h1>
        <p className="truncate text-muted-foreground text-xs">{artist}</p>
      </div>

      <Button
        type="button"
        variant="outline"
        size="icon"
        onClick={onOpenMenu}
        aria-label={isGameStarted ? "Pause" : "Open menu"}
        className="rounded-none border-white/15 bg-[#141633]/60 font-mono text-xs uppercase tracking-wider backdrop-blur-sm hover:border-accent/60 hover:bg-accent/10"
      >
        {isGameStarted ? <Pause /> : <Menu />}
      </Button>
    </header>
  );
}
