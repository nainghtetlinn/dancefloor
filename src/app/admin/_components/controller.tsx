"use client";

import { Music, Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useStudioStore } from "../lib/useStudioStore";

function formatTime(seconds: number) {
  if (Number.isNaN(seconds) || seconds < 0) return "0:00";
  const minutes = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${minutes}:${secs.toString().padStart(2, "0")}`;
}

export const Controller = () => {
  const title = useStudioStore((s) => s.title);
  const artist = useStudioStore((s) => s.artist);
  const isPlaying = useStudioStore((s) => s.isPlaying);
  const currentTime = useStudioStore((s) => s.currentTime);
  const duration = useStudioStore((s) => s.duration);
  const play = useStudioStore((s) => s.play);
  const pause = useStudioStore((s) => s.pause);
  const restart = useStudioStore((s) => s.restart);

  return (
    <div className="flex items-center justify-between p-2">
      <div className="flex items-center gap-2">
        <Music size={26} className="text-primary" />
        <div>
          <h6 className="mb-1">{title}</h6>
          <p className="text-muted-foreground text-xs">{artist}</p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <p className="text-xs">
          <span className="text-muted-foreground">{formatTime(duration)}</span>{" "}
          / {formatTime(currentTime)}
        </p>
        <Button size={"icon"} variant={"outline"} onClick={restart}>
          <RotateCcw />
        </Button>
        <Button size={"icon"} onClick={isPlaying ? pause : () => play()}>
          {isPlaying ? <Pause /> : <Play />}
        </Button>
      </div>
    </div>
  );
};
