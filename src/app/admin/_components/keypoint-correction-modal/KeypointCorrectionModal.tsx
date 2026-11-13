"use client";

import {
  ChevronLeft,
  ChevronRight,
  Layers,
  Move,
  Pause,
  Play,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { Keypoints } from "@/stores/useMoveNetStore";
import { useSettingsStore } from "@/stores/useSettingsStore";
import {
  type RecordedFrame,
  useRecordingStore,
} from "../../lib/useRecordingStore";
import type { EditorTool } from "./constants";
import { EditorCanvas } from "./EditorCanvas";
import { SkeletonInspector } from "./SkeletonInspector";
import { useTakePlayback } from "./useTakePlayback";

export function KeypointCorrectionModal() {
  const selectedTakeId = useRecordingStore((s) => s.selectedTakeId);
  const takes = useRecordingStore((s) => s.takes);
  const selectTake = useRecordingStore((s) => s.selectTake);
  const updateTakeFrames = useRecordingStore((s) => s.updateTakeFrames);

  const threshold = useSettingsStore((s) => s.threshold);
  const mirrorCamera = useSettingsStore((s) => s.mirrorCamera);

  const selectedTake = takes.find((t) => t.id === selectedTakeId) ?? null;

  const [editedFrames, setEditedFrames] = useState<RecordedFrame[]>([]);
  const [frameIndex, setFrameIndex] = useState(0);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [showPrevFrame, setShowPrevFrame] = useState(true);
  const [tool, setTool] = useState<EditorTool>("drag");

  const { isPlaying, interpolatedKeypoints, startPlayback, stopPlayback } =
    useTakePlayback({
      frames: editedFrames,
      threshold,
      onFrameChange: setFrameIndex,
    });

  // Initialise edit copy when take changes
  useEffect(() => {
    if (!selectedTake) return;
    const cloned = selectedTake.frames.map((f) => ({
      ...f,
      keypoints: [...f.keypoints] as Keypoints,
    }));
    setEditedFrames(cloned);
    setFrameIndex(0);
    setActiveIndex(null);
    setTool("drag");
  }, [selectedTake]);

  const currentFrame = editedFrames[frameIndex];
  const prevFrame = frameIndex > 0 ? editedFrames[frameIndex - 1] : null;
  const frameCount = editedFrames.length;

  const displayKeypoints =
    isPlaying && interpolatedKeypoints
      ? interpolatedKeypoints
      : currentFrame?.keypoints;

  const handleKeypointMove = useCallback(
    (index: number, y: number, x: number) => {
      setEditedFrames((prev) => {
        const next = [...prev];
        const frame = {
          ...next[frameIndex],
          keypoints: [...next[frameIndex].keypoints] as Keypoints,
        };
        const currentScore = frame.keypoints[index][2];
        frame.keypoints[index] = [y, x, Math.max(currentScore, 1.0)];
        next[frameIndex] = frame;
        return next;
      });
    },
    [frameIndex],
  );

  const handleKeypointPlace = useCallback(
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
      setActiveIndex(null);
    },
    [frameIndex],
  );

  const handleKeypointRemove = useCallback(
    (index: number) => {
      setEditedFrames((prev) => {
        const next = [...prev];
        const frame = {
          ...next[frameIndex],
          keypoints: [...next[frameIndex].keypoints] as Keypoints,
        };
        const [y, x] = frame.keypoints[index];
        frame.keypoints[index] = [y, x, 0];
        next[frameIndex] = frame;
        return next;
      });
      // If the removed point was armed, clear it so the user stays in clean remove/drag mode
      setActiveIndex((prev) => (prev === index ? null : prev));
    },
    [frameIndex],
  );

  // Allow Delete / Backspace to remove the currently active keypoint
  useEffect(() => {
    if (!selectedTakeId || activeIndex === null) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Delete" || e.key === "Backspace") {
        if (
          document.activeElement instanceof HTMLInputElement ||
          document.activeElement instanceof HTMLTextAreaElement
        ) {
          return;
        }
        e.preventDefault();
        handleKeypointRemove(activeIndex);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedTakeId, activeIndex, handleKeypointRemove]);

  const handleSave = useCallback(() => {
    if (!selectedTakeId) return;
    stopPlayback();
    updateTakeFrames(selectedTakeId, editedFrames);
    selectTake(null);
  }, [
    selectedTakeId,
    editedFrames,
    updateTakeFrames,
    selectTake,
    stopPlayback,
  ]);

  const handleDiscard = useCallback(() => {
    stopPlayback();
    selectTake(null);
  }, [selectTake, stopPlayback]);

  if (!selectedTake) return null;

  return (
    <Dialog
      open={!!selectedTakeId}
      onOpenChange={(open) => !open && handleDiscard()}
    >
      <DialogContent className="max-h-[90dvh] w-[calc(100vw-2rem)] max-w-[1100px] overflow-y-auto sm:max-w-[1100px]">
        <DialogHeader>
          <DialogTitle>
            Correct Keypoints — Take{" "}
            {takes.findIndex((t) => t.id === selectedTakeId) + 1}
          </DialogTitle>
        </DialogHeader>

        {/* Frame scrubber bar */}
        <div className="flex items-center gap-2">
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  size="icon"
                  variant={isPlaying ? "destructive" : "secondary"}
                  className="size-8 shrink-0"
                  onClick={() => {
                    if (isPlaying) {
                      stopPlayback();
                    } else {
                      startPlayback(frameIndex);
                    }
                  }}
                  aria-label={isPlaying ? "Stop playback" : "Play take"}
                >
                  {isPlaying ? (
                    <Pause className="size-4" />
                  ) : (
                    <Play className="size-4" />
                  )}
                </Button>
              }
            />
            <TooltipContent>
              {isPlaying ? "Stop playback" : "Play choreography"}
            </TooltipContent>
          </Tooltip>
          <Button
            size="icon"
            variant="outline"
            className="size-8 shrink-0"
            disabled={frameIndex === 0 || isPlaying}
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
            disabled={isPlaying}
            className="flex-1"
            aria-label="Frame scrubber"
          />
          <Button
            size="icon"
            variant="outline"
            className="size-8 shrink-0"
            disabled={frameIndex >= frameCount - 1 || isPlaying}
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

        {/* Main Workspace: Side-by-Side on Desktop */}
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[1fr_320px]">
          {/* Left Column: Canvas */}
          {currentFrame && (
            <EditorCanvas
              keypoints={displayKeypoints}
              prevKeypoints={prevFrame?.keypoints}
              showPrevFrame={showPrevFrame}
              threshold={threshold}
              mirror={mirrorCamera}
              tool={tool}
              activeIndex={activeIndex}
              onSelectKeypoint={setActiveIndex}
              onKeypointMove={handleKeypointMove}
              onKeypointPlace={handleKeypointPlace}
              onKeypointRemove={handleKeypointRemove}
            />
          )}

          {/* Right Column: Interactive Skeleton Inspector */}
          <div className="flex flex-col gap-3 rounded-lg border border-border bg-card/40 p-3">
            <div className="flex items-center justify-between gap-2 border-border border-b pb-2">
              <span className="font-medium text-xs">Skeleton Inspector</span>
              <div
                className="flex items-center gap-1.5"
                title="Show previous frame ghost pose and movement vectors"
              >
                <Label
                  htmlFor="show-prev-frame"
                  className="flex cursor-pointer items-center gap-1 font-medium text-[11px] text-muted-foreground"
                >
                  <Layers className="size-3.5" />
                  Prev pose
                </Label>
                <Switch
                  id="show-prev-frame"
                  checked={showPrevFrame}
                  onCheckedChange={setShowPrevFrame}
                  className="origin-right scale-75 cursor-pointer"
                />
              </div>
            </div>

            {/* Tool Mode Toggle Group: Drag vs Remove */}
            <ToggleGroup
              variant={"outline"}
              aria-label="Keypoint edit mode"
              value={[tool]}
              onValueChange={(val) => val[0] && setTool(val[0] as EditorTool)}
            >
              <ToggleGroupItem value="drag">
                <Move />
                Drag
              </ToggleGroupItem>
              <ToggleGroupItem
                value="remove"
                className="focus-visible:border-destructive/40 focus-visible:ring-destructive/20 data-[pressed]:border-destructive/40 data-[pressed]:bg-destructive/10 data-[pressed]:text-destructive hover:data-[pressed]:bg-destructive/20 dark:data-[pressed]:bg-destructive/20 dark:focus-visible:ring-destructive/40 dark:hover:data-[pressed]:bg-destructive/30"
              >
                <Trash2 />
                Remove
              </ToggleGroupItem>
            </ToggleGroup>

            {currentFrame && (
              <SkeletonInspector
                keypoints={currentFrame.keypoints}
                threshold={threshold}
                mirror={mirrorCamera}
                tool={tool}
                activeIndex={activeIndex}
                onSelectKeypoint={setActiveIndex}
                onKeypointRemove={handleKeypointRemove}
              />
            )}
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
