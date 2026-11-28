import { ChevronLeft, Music, Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDuration } from "@/lib/utils";
import { useAudioStore } from "../../_lib/useAudioStore";

export const PlaybackBar = () => {
  const title = useAudioStore((s) => s.title);
  const artist = useAudioStore((s) => s.artist);
  const duration = useAudioStore((s) => s.duration);
  const currentTime = useAudioStore((s) => s.currentTime);
  const isPlaying = useAudioStore((s) => s.isPlaying);
  const play = useAudioStore((s) => s.play);
  const pause = useAudioStore((s) => s.pause);
  const restart = useAudioStore((s) => s.restart);
  const deleteAudio = useAudioStore((s) => s.delete);

  return (
    <div className="flex items-center justify-between gap-4">
      <div className="flex items-center gap-2">
        <Button variant={"secondary"} size={"icon"} onClick={deleteAudio}>
          <ChevronLeft />
        </Button>
        <div className="p-1">
          <Music size={20} className="text-primary" />
        </div>
        <h2 className="font-semibold text-base sm:text-lg">{title}</h2>
        <p className="text-muted-foreground text-xs">{artist}</p>
      </div>

      <div className="flex items-center gap-2">
        <p className="shrink-0 font-mono text-muted-foreground text-xs tabular-nums">
          {formatDuration(currentTime)} / {formatDuration(duration)}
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
