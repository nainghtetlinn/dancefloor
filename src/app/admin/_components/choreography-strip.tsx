"use client";

import { Trash2, Video } from "lucide-react";
import { useEffect, useRef } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { drawPose } from "@/hooks/use-draw";
import { useSettingsStore } from "@/stores/useSettingsStore";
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

// ── Single take card ──────────────────────────────────────────────────────────

function TakeCard({ take, index }: { take: RecordedTake; index: number }) {
  const selectTake = useRecordingStore((s) => s.selectTake);
  const deleteTake = useRecordingStore((s) => s.deleteTake);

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
      <TakePreview take={take} />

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

  if (takes.length === 0) {
    return (
      <div className="mb-8 flex flex-1 flex-col items-center justify-center space-y-4">
        <Video className="h-12 w-12 text-muted-foreground" />
        <p className="text-muted-foreground">No recordings yet.</p>
      </div>
    );
  }

  return (
    <div>
      <p className="mb-2 text-muted-foreground text-xs">
        Recorded takes — click to review &amp; correct keypoints
      </p>
      <div className="flex flex-wrap gap-3">
        {takes.map((take, i) => (
          <TakeCard key={take.id} take={take} index={i} />
        ))}
      </div>
    </div>
  );
}
