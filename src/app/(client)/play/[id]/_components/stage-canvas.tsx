"use client";

import {
  ArrowLeft,
  ListMusic,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import type { RefObject } from "react";
import { Button } from "@/components/ui/button";

interface StageCanvasProps {
  stageContainerRef: RefObject<HTMLDivElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  title: string;
  artist: string;
  isLoading: boolean;
  choreographyLoading: boolean;
  stageError: string | null;
  showPrePlayOverlay: boolean;
  showCompleteOverlay: boolean;
  onRetry: () => void;
  onStart: () => void;
  onReplay: () => void;
}

/**
 * Full-bleed transparent Play Stage canvas container with loading, error, pre-play, and completion overlays.
 */
export function StageCanvas({
  stageContainerRef,
  canvasRef,
  title,
  artist,
  isLoading,
  choreographyLoading,
  stageError,
  showPrePlayOverlay,
  showCompleteOverlay,
  onRetry,
  onStart,
  onReplay,
}: StageCanvasProps) {
  return (
    <div ref={stageContainerRef} className="relative min-h-0 w-full flex-1">
      <canvas
        ref={canvasRef}
        aria-label={`${title} choreography stage`}
        className="block h-full w-full"
      />

      {isLoading && (
        <div
          role="status"
          aria-live="polite"
          className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-[#09090d]/70 backdrop-blur-sm"
        >
          <Loader2 className="size-8 animate-spin text-accent" />
          <p className="font-mono text-foreground text-xs uppercase tracking-[0.2em]">
            {choreographyLoading
              ? "Loading Choreography..."
              : "Preparing Audio Stage..."}
          </p>
        </div>
      )}

      {stageError && (
        <div
          role="alert"
          className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-[#09090d]/85 p-6 text-center backdrop-blur-sm"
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
              <ArrowLeft className="size-3.5" />
              <span>Back to Tracks</span>
            </Link>
          </div>
        </div>
      )}

      {showPrePlayOverlay && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
          <Button
            type="button"
            size="lg"
            onClick={onStart}
            className="pointer-events-auto h-12 rounded-none border border-accent/50 bg-[#141633]/80 px-8 font-mono text-foreground text-sm uppercase tracking-[0.18em] shadow-[0_0_24px_rgba(34,211,238,0.25)] backdrop-blur-md hover:border-accent hover:bg-accent/20"
          >
            <Play className="size-4 fill-current" />
            <span>Play</span>
          </Button>
        </div>
      )}

      {showCompleteOverlay && (
        <div
          role="dialog"
          aria-labelledby="track-complete-title"
          className="absolute inset-0 z-15 flex flex-col items-center justify-center gap-4 bg-[#09090d]/82 p-6 text-center backdrop-blur-sm"
        >
          <div className="flex items-center gap-2 border border-accent/40 bg-accent/10 px-3 py-1 font-mono text-accent text-xs uppercase tracking-[0.22em]">
            <Sparkles aria-hidden="true" className="size-3.5" />
            <span>Track Cleared</span>
          </div>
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
              onClick={onReplay}
              className="rounded-none font-mono text-xs uppercase tracking-wider"
            >
              <RotateCcw className="size-3.5" />
              <span>Replay</span>
            </Button>
            <Link
              href="/tracks"
              className="inline-flex h-9 items-center justify-center gap-2 rounded-none border border-white/20 bg-white/[0.04] px-4 font-mono text-foreground text-xs uppercase tracking-wider transition-colors hover:border-accent/60 hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <ListMusic className="size-3.5" />
              <span>Browse Tracks</span>
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
