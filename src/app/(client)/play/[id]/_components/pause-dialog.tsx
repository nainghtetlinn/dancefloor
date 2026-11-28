"use client";

import {
  ArrowLeft,
  FlipHorizontal2,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Slider } from "@/components/ui/slider";

interface PauseDialogProps {
  open: boolean;
  title: string;
  artist: string;
  musicVolume: number;
  muted: boolean;
  playerMirror: boolean;
  onResume: () => void;
  onRestart: () => void;
  onToggleMirror: () => void;
  onToggleMuted: () => void;
  onVolumeChange: (nextVolume: number) => void;
}

/**
 * Modal Pause dialog exposing Resume, persisted Music Volume/Mute controls,
 * Restart, Mirror toggle, and Back to Tracks navigation.
 */
export function PauseDialog({
  open,
  title,
  artist,
  musicVolume,
  muted,
  playerMirror,
  onResume,
  onRestart,
  onToggleMirror,
  onToggleMuted,
  onVolumeChange,
}: PauseDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          onResume();
        }
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="rounded-none border border-white/15 bg-[#141633]/95 p-6 text-foreground backdrop-blur-md sm:max-w-sm"
      >
        <DialogHeader className="gap-1 text-center">
          <DialogTitle className="font-extrabold text-xl uppercase tracking-[0.14em]">
            Paused
          </DialogTitle>
          <DialogDescription className="truncate text-xs">
            {title} &mdash; {artist}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <Button
            type="button"
            onClick={onResume}
            className="h-10 w-full rounded-none font-mono text-xs uppercase tracking-wider"
          >
            <Play className="size-3.5 fill-current" />
            <span>Resume</span>
          </Button>

          <div className="flex flex-col gap-2 border border-white/10 bg-white/[0.03] p-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-muted-foreground text-xs uppercase tracking-wider">
                Music Volume
              </span>
              <span className="font-mono text-foreground text-xs tabular-nums">
                {muted ? 0 : musicVolume}%
              </span>
            </div>
            <div className="flex items-center gap-3">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={onToggleMuted}
                aria-label={muted ? "Unmute" : "Mute"}
                className="shrink-0 rounded-none"
              >
                {muted || musicVolume === 0 ? (
                  <VolumeX className="size-4 text-muted-foreground" />
                ) : (
                  <Volume2 className="size-4 text-accent" />
                )}
              </Button>
              <Slider
                value={[muted ? 0 : musicVolume]}
                min={0}
                max={100}
                step={1}
                aria-label="Music Volume"
                onValueChange={(value) => {
                  const next = typeof value === "number" ? value : value[0];
                  onVolumeChange(next);
                }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={onRestart}
              className="rounded-none font-mono text-xs uppercase tracking-wider"
            >
              <RotateCcw className="size-3.5" />
              <span>Restart</span>
            </Button>
            <Button
              type="button"
              variant={playerMirror ? "default" : "outline"}
              aria-pressed={playerMirror}
              onClick={onToggleMirror}
              className="rounded-none font-mono text-xs uppercase tracking-wider"
            >
              <FlipHorizontal2 className="size-3.5" />
              <span>Mirror</span>
            </Button>
          </div>

          <Link
            href="/tracks"
            className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-none border border-white/20 bg-white/[0.04] px-4 font-mono text-foreground text-xs uppercase tracking-wider transition-colors hover:border-accent/60 hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <ArrowLeft className="size-3.5" />
            <span>Back to Tracks</span>
          </Link>
        </div>
      </DialogContent>
    </Dialog>
  );
}
