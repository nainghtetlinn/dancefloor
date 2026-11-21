"use client";

import { Trash2, Video } from "lucide-react";
import { useEffect, useRef } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { drawPose } from "@/hooks/use-draw";
import { cn } from "@/lib/utils";
import { useSettingsStore } from "@/stores/useSettingsStore";
import {
  type RecordedTake,
  useRecordingStore,
} from "../../lib/useRecordingStore";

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
      className="block"
      style={{ width, height, aspectRatio: "4/3" }}
    />
  );
}

// ── Single take card ──────────────────────────────────────────────────────────

function TakeCard({ take, index }: { take: RecordedTake; index: number }) {
  const deleteTake = useRecordingStore((s) => s.deleteTake);
  const selectTake = useRecordingStore((s) => s.selectTake);
  const selectedTakeId = useRecordingStore((s) => s.selectedTakeId);
  const isSelected = selectedTakeId === take.id;

  const durationSec =
    take.frames.length > 0
      ? (
          take.frames[take.frames.length - 1].audioTimestamp -
          take.frames[0].audioTimestamp
        ).toFixed(1)
      : "0.0";

  const keyPoseCount = take.keyPoses?.length ?? 0;

  return (
    <div
      className={cn(
        "relative flex shrink-0 cursor-pointer flex-col overflow-hidden border border-border bg-card transition-all hover:border-primary",
        isSelected && "border-primary shadow-sm ring-2 ring-primary/40",
      )}
      style={{ width: 160 }}
      onClick={() => selectTake(isSelected ? null : take.id)}
      onKeyDown={(e) =>
        e.key === "Enter" && selectTake(isSelected ? null : take.id)
      }
      tabIndex={0}
      role="button"
      aria-label={`Edit key poses for take ${index + 1}`}
    >
      <TakePreview take={take} />

      <div className="flex items-center justify-between gap-1 px-2 py-1.5">
        <span className="font-medium text-xs">Take {index + 1}</span>
        <div className="flex items-center gap-1">
          {keyPoseCount > 0 && (
            <Badge variant="default" className="font-mono text-[10px]">
              {keyPoseCount} {keyPoseCount === 1 ? "pose" : "poses"}
            </Badge>
          )}
          <Badge variant="secondary" className="font-mono text-[10px]">
            {take.frames.length}f
          </Badge>
          <Badge variant="outline" className="font-mono text-[10px]">
            {durationSec}s
          </Badge>
        </div>
      </div>

      <div className="flex items-center justify-end gap-1 px-2 pb-2">
        <Button
          size="icon"
          variant="destructive"
          className="size-6"
          onClick={(e) => {
            e.stopPropagation();
            deleteTake(take.id);
          }}
          aria-label="Delete take"
        >
          <Trash2 />
        </Button>
      </div>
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
        Recorded takes — click to edit and pick key poses
      </p>
      <div className="flex flex-wrap gap-3">
        {takes.map((take, i) => (
          <TakeCard key={take.id} take={take} index={i} />
        ))}
      </div>
    </div>
  );
}
