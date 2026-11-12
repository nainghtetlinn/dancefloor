"use client";

import {
  ChevronLeft,
  ChevronRight,
  MousePointerClick,
  Move,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Slider } from "@/components/ui/slider";
import { Toggle } from "@/components/ui/toggle";
import { drawPose } from "@/hooks/use-draw";
import { cn } from "@/lib/utils";
import type { Keypoints } from "@/stores/useMoveNetStore";
import { useSettingsStore } from "@/stores/useSettingsStore";
import {
  type RecordedFrame,
  useRecordingStore,
} from "../lib/useRecordingStore";

// MoveNet 17-keypoint names (COCO order)
const KEYPOINT_NAMES = [
  "Nose",
  "Left Eye",
  "Right Eye",
  "Left Ear",
  "Right Ear",
  "Left Shoulder",
  "Right Shoulder",
  "Left Elbow",
  "Right Elbow",
  "Left Wrist",
  "Right Wrist",
  "Left Hip",
  "Right Hip",
  "Left Knee",
  "Right Knee",
  "Left Ankle",
  "Right Ankle",
] as const;

type Mode = "drag" | "add";

// Canvas dimensions for the editor
const CANVAS_W = 480;
const CANVAS_H = 360;

// Hit-test radius in CSS pixels
const HIT_RADIUS = 14;

interface EditorCanvasProps {
  keypoints: Keypoints;
  threshold: number;
  mirror: boolean;
  mode: Mode;
  addTargetIndex: number | null;
  highlightIndex: number | null;
  onKeypointMove: (index: number, y: number, x: number) => void;
  onKeypointAdd: (index: number, y: number, x: number) => void;
}

function EditorCanvas({
  keypoints,
  threshold,
  mirror,
  mode,
  addTargetIndex,
  highlightIndex,
  onKeypointMove,
  onKeypointAdd,
}: EditorCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragIndexRef = useRef<number | null>(null);
  const isDraggingRef = useRef(false);

  // Redraw whenever keypoints / options change
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(CANVAS_W * dpr);
    canvas.height = Math.round(CANVAS_H * dpr);
    canvas.style.width = `${CANVAS_W}px`;
    canvas.style.height = `${CANVAS_H}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.fillStyle = "#0a0a0a";
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Draw skeleton
    drawPose(ctx, keypoints, CANVAS_W, CANVAS_H, {
      threshold,
      mirror,
      point: { size: 10 },
      segment: { width: 2 },
    });

    // Draw low-confidence rings (dashed orange)
    const projectX = (normX: number) => (mirror ? 1 - normX : normX) * CANVAS_W;
    const projectY = (normY: number) => normY * CANVAS_H;

    for (let i = 0; i < keypoints.length; i++) {
      const [y, x, score] = keypoints[i];
      if (score > 0 && score < threshold) {
        const px = projectX(x);
        const py = projectY(y);
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = "oklch(0.769 0.188 70.08)"; // orange-ish
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px, py, 8, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Highlight selected keypoint
    if (highlightIndex !== null) {
      const [y, x] = keypoints[highlightIndex];
      const px = projectX(x);
      const py = projectY(y);
      ctx.save();
      ctx.strokeStyle = "oklch(0.858 0.135 199)"; // accent
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(px, py, 12, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }, [keypoints, threshold, mirror, highlightIndex]);

  // Convert pointer event position to normalised [y, x]
  const toNorm = useCallback(
    (e: PointerEvent): [number, number] => {
      const canvas = canvasRef.current!;
      const rect = canvas.getBoundingClientRect();
      const cx = (e.clientX - rect.left) / rect.width;
      const cy = (e.clientY - rect.top) / rect.height;
      // un-mirror if needed
      const nx = mirror ? 1 - cx : cx;
      return [cy, nx];
    },
    [mirror],
  );

  // Find nearest keypoint within HIT_RADIUS
  const findHit = useCallback(
    (e: PointerEvent): number | null => {
      const canvas = canvasRef.current!;
      const rect = canvas.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;

      let best: number | null = null;
      let bestDist = HIT_RADIUS;

      for (let i = 0; i < keypoints.length; i++) {
        const [y, x] = keypoints[i];
        const px = (mirror ? 1 - x : x) * CANVAS_W;
        const py = y * CANVAS_H;
        const dist = Math.hypot(cx - px, cy - py);
        if (dist < bestDist) {
          bestDist = dist;
          best = i;
        }
      }

      return best;
    },
    [keypoints, mirror],
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      e.stopPropagation();
      const nativeEvent = e.nativeEvent;

      if (mode === "add" && addTargetIndex !== null) {
        const [ny, nx] = toNorm(nativeEvent);
        onKeypointAdd(addTargetIndex, ny, nx);
        return;
      }

      if (mode === "drag") {
        const hit = findHit(nativeEvent);
        if (hit !== null) {
          dragIndexRef.current = hit;
          isDraggingRef.current = true;
          (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId);
        }
      }
    },
    [mode, addTargetIndex, toNorm, findHit, onKeypointAdd],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      e.stopPropagation();
      if (!isDraggingRef.current || dragIndexRef.current === null) return;
      const [ny, nx] = toNorm(e.nativeEvent);
      onKeypointMove(dragIndexRef.current, ny, nx);
    },
    [toNorm, onKeypointMove],
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      e.stopPropagation();
      isDraggingRef.current = false;
      dragIndexRef.current = null;
    },
    [],
  );

  return (
    <canvas
      ref={canvasRef}
      width={CANVAS_W}
      height={CANVAS_H}
      style={{ width: CANVAS_W, height: CANVAS_H, touchAction: "none" }}
      className={cn(
        "rounded border border-border",
        mode === "drag" ? "cursor-crosshair" : "cursor-cell",
      )}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
    />
  );
}

// ── The modal ─────────────────────────────────────────────────────────────────

export function KeypointCorrectionModal() {
  const selectedTakeId = useRecordingStore((s) => s.selectedTakeId);
  const takes = useRecordingStore((s) => s.takes);
  const selectTake = useRecordingStore((s) => s.selectTake);
  const updateTakeFrames = useRecordingStore((s) => s.updateTakeFrames);

  const threshold = useSettingsStore((s) => s.threshold);
  const mirrorCamera = useSettingsStore((s) => s.mirrorCamera);

  const selectedTake = takes.find((t) => t.id === selectedTakeId) ?? null;

  // Local mutable copy of frames for editing
  const [editedFrames, setEditedFrames] = useState<RecordedFrame[]>([]);
  const [frameIndex, setFrameIndex] = useState(0);
  const [mode, setMode] = useState<Mode>("drag");
  // Which keypoint index to place when in "add" mode
  const [addTargetIndex, setAddTargetIndex] = useState<number | null>(null);
  // Highlighted keypoint in the sidebar list
  const [highlightIndex, setHighlightIndex] = useState<number | null>(null);

  // Initialise edit copy when take changes
  useEffect(() => {
    if (!selectedTake) return;
    setEditedFrames(
      selectedTake.frames.map((f) => ({
        ...f,
        keypoints: [...f.keypoints] as Keypoints,
      })),
    );
    setFrameIndex(0);
    setMode("drag");
    setAddTargetIndex(null);
    setHighlightIndex(null);
  }, [selectedTake]);

  const currentFrame = editedFrames[frameIndex];
  const frameCount = editedFrames.length;

  const handleKeypointMove = useCallback(
    (index: number, y: number, x: number) => {
      setEditedFrames((prev) => {
        const next = [...prev];
        const frame = {
          ...next[frameIndex],
          keypoints: [...next[frameIndex].keypoints] as Keypoints,
        };
        const kp = frame.keypoints[index];
        frame.keypoints[index] = [y, x, Math.max(kp[2], 1.0)];
        next[frameIndex] = frame;
        return next;
      });
    },
    [frameIndex],
  );

  const handleKeypointAdd = useCallback(
    (index: number, y: number, x: number) => {
      setEditedFrames((prev) => {
        const next = [...prev];
        const frame = {
          ...next[frameIndex],
          keypoints: [...next[frameIndex].keypoints] as Keypoints,
        };
        frame.keypoints[index] = [y, x, 1.0];
        next[frameIndex] = frame;
        return next;
      });
      // Switch back to drag after placing
      setMode("drag");
      setAddTargetIndex(null);
    },
    [frameIndex],
  );

  const handleSave = useCallback(() => {
    if (!selectedTakeId) return;
    updateTakeFrames(selectedTakeId, editedFrames);
    selectTake(null);
  }, [selectedTakeId, editedFrames, updateTakeFrames, selectTake]);

  const handleDiscard = useCallback(() => {
    selectTake(null);
  }, [selectTake]);

  // Sort sidebar: low-confidence first
  const sortedKeypoints = useMemo(() => {
    if (!currentFrame) return [];
    return currentFrame.keypoints
      .map((kp, i) => ({ index: i, kp }))
      .sort((a, b) => a.kp[2] - b.kp[2]);
  }, [currentFrame]);

  if (!selectedTake) return null;

  return (
    <Dialog
      open={!!selectedTakeId}
      onOpenChange={(open) => !open && handleDiscard()}
    >
      <DialogContent className="max-h-[95dvh] max-w-[900px] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            Correct Keypoints — Take{" "}
            {takes.findIndex((t) => t.id === selectedTakeId) + 1}
          </DialogTitle>
        </DialogHeader>

        {/* Frame navigation */}
        <div className="flex items-center gap-2">
          <Button
            size="icon"
            variant="outline"
            disabled={frameIndex === 0}
            onClick={() => setFrameIndex((i) => Math.max(0, i - 1))}
          >
            <ChevronLeft />
          </Button>
          <Slider
            min={0}
            max={Math.max(0, frameCount - 1)}
            step={1}
            value={[frameIndex]}
            onValueChange={(val) =>
              setFrameIndex(Array.isArray(val) ? val[0] : val)
            }
            className="flex-1"
            aria-label="Frame scrubber"
          />
          <Button
            size="icon"
            variant="outline"
            disabled={frameIndex >= frameCount - 1}
            onClick={() =>
              setFrameIndex((i) => Math.min(frameCount - 1, i + 1))
            }
          >
            <ChevronRight />
          </Button>
          <span className="shrink-0 font-mono text-muted-foreground text-xs tabular-nums">
            {frameIndex + 1} / {frameCount}
          </span>
          <span className="shrink-0 font-mono text-muted-foreground text-xs tabular-nums">
            {currentFrame?.audioTimestamp.toFixed(2)}s
          </span>
        </div>

        {/* Mode toolbar */}
        <div className="flex items-center gap-2">
          <Toggle
            variant="outline"
            size="sm"
            pressed={mode === "drag"}
            onPressedChange={(pressed) => {
              if (pressed) {
                setMode("drag");
                setAddTargetIndex(null);
              }
            }}
          >
            <Move data-icon="inline-start" />
            Drag
          </Toggle>
          <Toggle
            variant="outline"
            size="sm"
            pressed={mode === "add"}
            onPressedChange={(pressed) => {
              if (pressed) {
                setMode("add");
              } else {
                setMode("drag");
                setAddTargetIndex(null);
              }
            }}
          >
            <MousePointerClick data-icon="inline-start" />
            Add Point
          </Toggle>
          {mode === "add" && (
            <span className="text-muted-foreground text-xs">
              {addTargetIndex !== null
                ? `Click canvas to place: ${KEYPOINT_NAMES[addTargetIndex]}`
                : "← Select a keypoint from the list first"}
            </span>
          )}
        </div>

        {/* Editor area */}
        <div className="flex gap-4 overflow-hidden">
          {/* Canvas */}
          {currentFrame && (
            <EditorCanvas
              keypoints={currentFrame.keypoints}
              threshold={threshold}
              mirror={mirrorCamera}
              mode={mode}
              addTargetIndex={addTargetIndex}
              highlightIndex={highlightIndex}
              onKeypointMove={handleKeypointMove}
              onKeypointAdd={handleKeypointAdd}
            />
          )}

          {/* Keypoint sidebar */}
          <div className="flex w-44 shrink-0 flex-col gap-1 overflow-y-auto">
            <p className="mb-1 text-muted-foreground text-xs">
              Keypoints{" "}
              <span className="text-[10px]">(low confidence first)</span>
            </p>
            {sortedKeypoints.map(({ index, kp }) => {
              const isLow = kp[2] < threshold;
              const isSelected = highlightIndex === index;
              return (
                <button
                  key={index}
                  type="button"
                  onClick={() => {
                    setHighlightIndex(isSelected ? null : index);
                    if (mode === "add") setAddTargetIndex(index);
                  }}
                  className={cn(
                    "flex items-center justify-between gap-1 rounded px-2 py-1 text-left text-xs transition-colors",
                    isSelected
                      ? "bg-primary text-primary-foreground"
                      : "hover:bg-muted",
                  )}
                >
                  <span className="truncate">{KEYPOINT_NAMES[index]}</span>
                  {isLow ? (
                    <Badge
                      variant="secondary"
                      className="shrink-0 font-mono text-[10px] text-orange-500"
                    >
                      ⚠ {kp[2].toFixed(2)}
                    </Badge>
                  ) : (
                    <Badge
                      variant="outline"
                      className="shrink-0 font-mono text-[10px]"
                    >
                      {kp[2].toFixed(2)}
                    </Badge>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={handleDiscard}>
            Discard
          </Button>
          <Button onClick={handleSave}>Save Changes</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
