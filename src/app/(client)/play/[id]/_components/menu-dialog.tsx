"use client";

import { ArrowLeft, Play, RotateCcw, Volume2, VolumeX } from "lucide-react";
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

interface MenuDialogProps {
  open: boolean;
  isPaused: boolean;
  title: string;
  artist: string;
  musicVolume: number;
  muted: boolean;
  onClose: () => void;
  onResume: () => void;
  onRestart: () => void;
  onToggleMuted: () => void;
  onVolumeChange: (nextVolume: number) => void;
}

/**
 * Modal Menu dialog for Play Stage with a top-right close icon button in both states.
 * Before the Track starts, exposes Back to Tracks and Music Volume/Mute controls;
 * once playback has started, pauses the Track and also exposes Resume and Restart.
 */
export function MenuDialog({
  open,
  isPaused,
  title,
  artist,
  musicVolume,
  muted,
  onClose,
  onResume,
  onRestart,
  onToggleMuted,
  onVolumeChange,
}: MenuDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          if (isPaused) {
            onResume();
          } else {
            onClose();
          }
        }
      }}
    >
      <DialogContent className="dark gap-5 rounded-none border border-accent/25 bg-[#111329]/95 p-6 text-foreground shadow-[0_0_40px_rgba(9,9,13,0.9),0_0_24px_rgba(34,211,238,0.12)] ring-0 backdrop-blur-md sm:max-w-sm">
        <DialogHeader className="gap-1.5 text-center">
          <DialogTitle className="font-extrabold text-2xl text-white uppercase tracking-[0.14em]">
            {isPaused ? "Paused" : "Menu"}
          </DialogTitle>
          <DialogDescription className="truncate text-white/70 text-xs">
            {title} &mdash; {artist}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-2.5">
          {isPaused && (
            <>
              <Button
                type="button"
                onClick={onResume}
                className="h-10 w-full rounded-none bg-primary font-mono text-primary-foreground text-xs uppercase tracking-[0.14em] shadow-[0_0_18px_rgba(217,70,239,0.28)] hover:bg-primary/90"
              >
                <Play className="size-3.5 fill-current" />
                <span>Resume</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                onClick={onRestart}
                className="h-10 w-full rounded-none border-white/20 bg-white/[0.04] font-mono text-white text-xs uppercase tracking-[0.14em] hover:border-accent/60 hover:bg-accent/15 hover:text-white"
              >
                <RotateCcw className="size-3.5" />
                <span>Restart</span>
              </Button>
            </>
          )}

          <Link
            href="/tracks"
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-none border border-white/15 bg-transparent px-4 font-mono text-white/85 text-xs uppercase tracking-[0.14em] transition-colors hover:border-white/35 hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <ArrowLeft className="size-3.5" />
            <span>Back to Tracks</span>
          </Link>
        </div>

        <div className="border-white/10 border-t pt-4">
          <div className="flex flex-col gap-2.5 border border-white/10 bg-white/[0.03] p-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-white/75 text-xs uppercase tracking-wider">
                Music Volume
              </span>
              <span className="font-mono text-white text-xs tabular-nums">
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
                className="shrink-0 rounded-none text-white/80 hover:bg-white/10 hover:text-white"
              >
                {muted || musicVolume === 0 ? (
                  <VolumeX className="size-4 text-white/55" />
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
        </div>
      </DialogContent>
    </Dialog>
  );
}
