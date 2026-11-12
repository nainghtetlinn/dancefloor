"use client";

import { Pause, Play, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { drawPose } from "@/hooks/use-draw";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { useAudioStore } from "../lib/useAudioStore";
import { type RecordedTake, useRecordingStore } from "../lib/useRecordingStore";

// ── Preview canvas (aspect-ratio matches recording: 4:3) ──────────────────────

function TakePreview({
  take,
  frameIndex,
  width = 160,
  height = 120,
}: {
  take: RecordedTake;
  /** Which frame to display. Defaults to the middle frame. */
  frameIndex?: number;
  width?: number;
  height?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const threshold = useSettingsStore((s) => s.threshold);
  const mirrorCamera = useSettingsStore((s) => s.mirrorCamera);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const idx = frameIndex ?? Math.floor(take.frames.length / 2);
    const frame = take.frames[idx] ?? take.frames[0];
    if (!frame) return;

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, width, height);

    drawPose(ctx, frame.keypoints, width, height, {
      threshold,
      mirror: mirrorCamera,
      point: { size: 5 },
      segment: { width: 1.5 },
    });
  }, [take, frameIndex, threshold, mirrorCamera, width, height]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      className="block rounded-t"
      style={{ width, height, aspectRatio: "4/3" }}
    />
  );
}

// ── Playback hook: animates a take synced to WaveSurfer ───────────────────────

function useTakePlayback(take: RecordedTake) {
  const ws = useAudioStore((s) => s.ws);
  const play = useAudioStore((s) => s.play);
  const pause = useAudioStore((s) => s.pause);

  const [isPlaying, setIsPlaying] = useState(false);
  const [activeFrameIndex, setActiveFrameIndex] = useState<number>(
    Math.floor(take.frames.length / 2),
  );

  const rafRef = useRef<number | null>(null);
  const isPlayingRef = useRef(false);

  const stopPlayback = useCallback(() => {
    isPlayingRef.current = false;
    setIsPlaying(false);
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    pause();
  }, [pause]);

  const startPlayback = useCallback(() => {
    if (!ws || take.frames.length === 0) return;

    const startTs = take.frames[0].audioTimestamp;
    const endTs = take.frames[take.frames.length - 1].audioTimestamp;

    ws.setTime(startTs);
    play();
    isPlayingRef.current = true;
    setIsPlaying(true);

    const tick = () => {
      if (!isPlayingRef.current) return;

      const current = ws.getCurrentTime();

      // Stop when we've passed the last frame
      if (current >= endTs + 0.1) {
        stopPlayback();
        return;
      }

      // Find the closest frame to current time
      let best = 0;
      let bestDelta = Math.abs(take.frames[0].audioTimestamp - current);
      for (let i = 1; i < take.frames.length; i++) {
        const d = Math.abs(take.frames[i].audioTimestamp - current);
        if (d < bestDelta) {
          bestDelta = d;
          best = i;
        }
      }
      setActiveFrameIndex(best);

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [ws, take, play, stopPlayback]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      isPlayingRef.current = false;
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  return { isPlaying, activeFrameIndex, startPlayback, stopPlayback };
}

// ── Single take card ──────────────────────────────────────────────────────────

function TakeCard({ take, index }: { take: RecordedTake; index: number }) {
  const selectTake = useRecordingStore((s) => s.selectTake);
  const deleteTake = useRecordingStore((s) => s.deleteTake);
  const { isPlaying, activeFrameIndex, startPlayback, stopPlayback } =
    useTakePlayback(take);

  const durationSec =
    take.frames.length > 0
      ? (
          take.frames[take.frames.length - 1].audioTimestamp -
          take.frames[0].audioTimestamp
        ).toFixed(1)
      : "0.0";

  return (
    <div
      className="group relative flex shrink-0 cursor-pointer flex-col overflow-hidden rounded-lg border border-border bg-card transition-colors hover:border-primary"
      style={{ width: 160 }}
      onClick={() => selectTake(take.id)}
      onKeyDown={(e) => e.key === "Enter" && selectTake(take.id)}
      tabIndex={0}
      role="button"
      aria-label={`Open take ${index + 1} for editing`}
    >
      <TakePreview
        take={take}
        frameIndex={isPlaying ? activeFrameIndex : undefined}
      />

      <div className="flex items-center justify-between gap-1 px-2 py-1.5">
        <span className="text-xs font-medium">Take {index + 1}</span>
        <div className="flex items-center gap-1">
          <Badge variant="secondary" className="font-mono text-[10px]">
            {take.frames.length}f
          </Badge>
          <Badge variant="outline" className="font-mono text-[10px]">
            {durationSec}s
          </Badge>
        </div>
      </div>

      {/* Play/Stop button */}
      <Button
        size="icon"
        variant={isPlaying ? "destructive" : "secondary"}
        className="absolute bottom-10 left-1/2 size-8 -translate-x-1/2 opacity-0 transition-opacity group-hover:opacity-100"
        onClick={(e) => {
          e.stopPropagation();
          if (isPlaying) {
            stopPlayback();
          } else {
            startPlayback();
          }
        }}
        aria-label={isPlaying ? "Stop playback" : "Play take"}
      >
        {isPlaying ? <Pause /> : <Play />}
      </Button>

      {/* Delete button — shown on hover */}
      <Button
        size="icon"
        variant="destructive"
        className="absolute top-1 right-1 size-6 opacity-0 transition-opacity group-hover:opacity-100"
        onClick={(e) => {
          e.stopPropagation();
          deleteTake(take.id);
        }}
        aria-label="Delete take"
      >
        <Trash2 />
      </Button>
    </div>
  );
}

// ── The strip itself ──────────────────────────────────────────────────────────

export function ChoreographyStrip() {
  const takes = useRecordingStore((s) => s.takes);

  if (takes.length === 0) return null;

  return (
    <div className="mt-4">
      <p className="mb-2 text-muted-foreground text-xs">
        Recorded takes — click to review &amp; correct keypoints
      </p>
      <div className="flex gap-3 overflow-x-auto pb-2">
        {takes.map((take, i) => (
          <TakeCard key={take.id} take={take} index={i} />
        ))}
      </div>
    </div>
  );
}
