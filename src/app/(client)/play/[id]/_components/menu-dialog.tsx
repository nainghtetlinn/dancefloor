"use client";

import { ArrowLeft, Play, RotateCcw, Settings } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface MenuDialogProps {
  open: boolean;
  title: string;
  artist: string;
  onResume: () => void;
  onRestart: () => void;
  onOpenSettings: () => void;
}

/**
 * Pause menu dialog for Play Stage, exposing Resume, Restart, Settings,
 * and Back to Tracks while playback is paused.
 */
export function MenuDialog({
  open,
  title,
  artist,
  onResume,
  onRestart,
  onOpenSettings,
}: MenuDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          onResume();
        }
      }}
    >
      <DialogContent className="dark gap-5 rounded-none border border-accent/25 bg-[#111329]/95 p-6 text-foreground shadow-[0_0_40px_rgba(9,9,13,0.9),0_0_24px_rgba(34,211,238,0.12)] ring-0 backdrop-blur-md sm:max-w-sm">
        <DialogHeader className="gap-1.5 text-center">
          <DialogTitle className="font-extrabold text-2xl text-white uppercase tracking-[0.14em]">
            Paused
          </DialogTitle>
          <DialogDescription className="truncate text-white/70 text-xs">
            {title} &mdash; {artist}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-2.5">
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

          <Button
            type="button"
            variant="outline"
            onClick={onOpenSettings}
            className="h-10 w-full rounded-none border-white/20 bg-white/[0.04] font-mono text-white text-xs uppercase tracking-[0.14em] hover:border-accent/60 hover:bg-accent/15 hover:text-white"
          >
            <Settings className="size-3.5" />
            <span>Settings</span>
          </Button>

          <Link
            href="/tracks"
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-none border border-white/15 bg-transparent px-4 font-mono text-white/85 text-xs uppercase tracking-[0.14em] transition-colors hover:border-white/35 hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <ArrowLeft className="size-3.5" />
            <span>Back to Tracks</span>
          </Link>
        </div>
      </DialogContent>
    </Dialog>
  );
}
