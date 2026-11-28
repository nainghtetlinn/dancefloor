"use client";

import { Play } from "lucide-react";
import type { RefObject } from "react";
import { Button } from "@/components/ui/button";

interface StageCanvasProps {
  stageContainerRef: RefObject<HTMLDivElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  title: string;
  showPrePlayOverlay: boolean;
  onStart: () => void;
}

/**
 * Full-bleed transparent Play Stage canvas container with floating Pre-Play start button.
 */
export function StageCanvas({
  stageContainerRef,
  canvasRef,
  title,
  showPrePlayOverlay,
  onStart,
}: StageCanvasProps) {
  return (
    <div ref={stageContainerRef} className="relative min-h-0 w-full flex-1">
      <canvas
        ref={canvasRef}
        aria-label={`${title} choreography stage`}
        className="block h-full w-full"
      />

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
    </div>
  );
}
