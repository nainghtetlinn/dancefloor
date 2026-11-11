"use client";

import { Pause, Play, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import WaveSurfer from "wavesurfer.js";
import Hover from "wavesurfer.js/dist/plugins/hover.esm.js";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

function formatTime(seconds: number) {
  if (Number.isNaN(seconds) || seconds < 0) return "0:00";
  const minutes = Math.floor(seconds / 60);
  const secondsRemainder = Math.floor(seconds % 60);
  return `${minutes}:${secondsRemainder.toString().padStart(2, "0")}`;
}

export function AudioMiniWaveForm({
  name,
  url,
  onRemove,
}: {
  name: string;
  url: string;
  onRemove: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const wavesurferRef = useRef<WaveSurfer>(null);

  const [loading, setLoading] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);

  useEffect(() => {
    if (!containerRef.current) return;

    setLoading(true);
    setIsPlaying(false);
    setCurrentTime(0);

    const ws = WaveSurfer.create({
      container: containerRef.current,
      height: 48,
      barWidth: 2,
      barRadius: 12,
      cursorWidth: 1,
      waveColor: "oklch(0.711 0.019 323.02)", // --muted-foreground
      progressColor: "oklch(0.452 0.211 324.591)", // --primary
      cursorColor: "oklch(0.858 0.135 199)", // --accent
      normalize: true,
      dragToSeek: true,
      hideScrollbar: true,
      autoScroll: false,
      plugins: [
        Hover.create({
          lineColor: "oklch(0.858 0.135 199)", // --accent
          lineWidth: 2,
          labelBackground: "#555",
          labelColor: "#fff",
          labelSize: "11px",
        }),
      ],
    });

    wavesurferRef.current = ws;
    ws.load(url);

    ws.on("decode", (d) => setDuration(d));
    ws.on("timeupdate", (t) => setCurrentTime(t));
    ws.on("play", () => setIsPlaying(true));
    ws.on("pause", () => setIsPlaying(false));
    ws.on("finish", () => {
      ws.setTime(0);
      setIsPlaying(false);
    });
    ws.on("ready", () => setLoading(false));

    return () => {
      ws.destroy();
      wavesurferRef.current = null;
    };
  }, [url]);

  const togglePlayPause = () => {
    wavesurferRef.current?.playPause();
  };

  const handleRemove = () => {
    if (wavesurferRef.current?.isPlaying()) {
      wavesurferRef.current.pause();
    }
    onRemove();
  };

  return (
    <div>
      <div ref={containerRef} className="relative w-full">
        {loading && <Skeleton className="absolute inset-0 z-10 h-[48px]" />}
      </div>
      <div className="mt-1 flex items-center justify-between gap-2">
        <p className="min-w-0 flex-1 truncate text-sm" title={name}>
          {name}
        </p>
        <div className="flex shrink-0 items-center gap-2">
          <div className="shrink-0 font-mono text-muted-foreground text-xs tabular-nums">
            {formatTime(currentTime)} / {formatTime(duration)}
          </div>
          <Button
            size={"icon"}
            variant={"secondary"}
            type="button"
            disabled={loading}
            onClick={togglePlayPause}
            aria-label={isPlaying ? "Pause audio" : "Play audio"}
          >
            {isPlaying ? <Pause /> : <Play />}
          </Button>
          <Button
            size={"icon"}
            variant={"destructive"}
            type="button"
            onClick={handleRemove}
            aria-label="Delete audio"
          >
            <Trash2 />
          </Button>
        </div>
      </div>
    </div>
  );
}
