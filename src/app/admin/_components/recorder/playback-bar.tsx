"use client";

import { Music, Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatTime } from "@/lib/utils";
import { useAudioStore } from "../../lib/useAudioStore";
import { useRecordingStore } from "../../lib/useRecordingStore";

export const PlaybackBar = () => {
  const title = useAudioStore((s) => s.title);
  const artist = useAudioStore((s) => s.artist);
  const isPlaying = useAudioStore((s) => s.isPlaying);
  const currentTime = useAudioStore((s) => s.currentTime);
  const duration = useAudioStore((s) => s.duration);
  const play = useAudioStore((s) => s.play);
  const pause = useAudioStore((s) => s.pause);
  const restart = useAudioStore((s) => s.restart);
  const status = useRecordingStore((s) => s.status);

  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <div className="p-1">
          <Music size={20} className="text-primary" />
        </div>
        <div className="flex items-center gap-2">
          <h2 className="font-semibold text-base sm:text-lg">{title}</h2>
          <p className="text-muted-foreground text-xs">{artist}</p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <p className="shrink-0 font-mono text-muted-foreground text-xs tabular-nums">
          {formatTime(currentTime)} / {formatTime(duration)}
        </p>
        <Button
          disabled={status !== "idle"}
          size={"icon"}
          variant={"outline"}
          onClick={restart}
        >
          <RotateCcw />
        </Button>
        <Button
          disabled={status !== "idle"}
          size={"icon"}
          onClick={isPlaying ? pause : () => play()}
        >
          {isPlaying ? <Pause /> : <Play />}
        </Button>
      </div>
    </div>
  );
};
