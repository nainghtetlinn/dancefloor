"use client";

import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CardHeader } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";

interface ScrubberBarProps {
  frameIndex: number;
  framesCount: number;
  currentTimestamp: number;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onPrevFrame: () => void;
  onNextFrame: () => void;
  onSeekFrame: (index: number) => void;
}

export const ScrubberBar = ({
  frameIndex,
  framesCount,
  currentTimestamp,
  isPlaying,
  onTogglePlay,
  onPrevFrame,
  onNextFrame,
  onSeekFrame,
}: ScrubberBarProps) => {
  const maxIndex = Math.max(0, framesCount - 1);

  return (
    <CardHeader>
      <div className="flex flex-wrap items-center gap-3">
        {/* Play/Pause */}
        <Button
          size="icon"
          disabled={framesCount === 0}
          onClick={onTogglePlay}
          aria-label={isPlaying ? "Pause playback" : "Play take"}
        >
          {isPlaying ? (
            <Pause className="size-4" />
          ) : (
            <Play className="size-4" />
          )}
        </Button>

        {/* Prev frame */}
        <Button
          size="icon"
          variant="outline"
          disabled={frameIndex <= 0 || isPlaying}
          onClick={onPrevFrame}
          aria-label="Previous frame"
        >
          <ChevronLeft className="size-4" />
        </Button>

        {/* Frame scrubber */}
        <Slider
          min={0}
          max={maxIndex}
          step={1}
          value={[frameIndex]}
          onValueChange={(val) => {
            if (!isPlaying) {
              const newIdx = Array.isArray(val) ? val[0] : val;
              if (typeof newIdx === "number" && !Number.isNaN(newIdx)) {
                onSeekFrame(newIdx);
              }
            }
          }}
          disabled={isPlaying || framesCount <= 1}
          className="flex-1"
          aria-label="Frame scrubber"
        />

        {/* Next frame */}
        <Button
          size="icon"
          variant="outline"
          disabled={frameIndex >= maxIndex || isPlaying}
          onClick={onNextFrame}
          aria-label="Next frame"
        >
          <ChevronRight className="size-4" />
        </Button>

        {/* Counters */}
        <span className="shrink-0 font-mono text-muted-foreground text-xs tabular-nums">
          {framesCount > 0 ? frameIndex + 1 : 0} / {framesCount}
        </span>
        <span className="shrink-0 font-mono text-muted-foreground text-xs tabular-nums">
          {currentTimestamp.toFixed(2)}s
        </span>
      </div>
    </CardHeader>
  );
};
