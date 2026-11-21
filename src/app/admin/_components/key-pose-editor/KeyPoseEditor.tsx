"use client";

import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Layers,
  Move,
  Pause,
  Play,
  Save,
  Trash2,
  Upload,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import type { Keypoints } from "@/stores/useMoveNetStore";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { useAudioStore } from "../../lib/useAudioStore";
import {
  type RecordedFrame,
  useRecordingStore,
} from "../../lib/useRecordingStore";
import type { EditorTool } from "./constants";
import { EditorCanvas } from "./EditorCanvas";
import { PoseThumbnail } from "./PoseThumbnail";
import { SkeletonInspector } from "./SkeletonInspector";
import { useTakePlayback } from "./useTakePlayback";

function findClosestFrameIndex(frames: RecordedFrame[], time: number): number {
  if (frames.length === 0) return 0;
  if (time <= frames[0].audioTimestamp) return 0;
  if (time >= frames[frames.length - 1].audioTimestamp)
    return frames.length - 1;

  let low = 0;
  let high = frames.length - 1;

  while (low <= high) {
    const mid = (low + high) >> 1;
    const midTime = frames[mid].audioTimestamp;
    if (midTime === time) return mid;
    if (midTime < time) {
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  const diffLow = Math.abs(frames[low].audioTimestamp - time);
  const diffHigh = Math.abs(frames[high].audioTimestamp - time);
  return diffLow < diffHigh ? low : high;
}

export function KeyPoseEditor() {
  const selectedTakeId = useRecordingStore((s) => s.selectedTakeId);
  const takes = useRecordingStore((s) => s.takes);
  const selectTake = useRecordingStore((s) => s.selectTake);
  const updateTakeFrames = useRecordingStore((s) => s.updateTakeFrames);
  const removeKeyPose = useRecordingStore((s) => s.removeKeyPose);
  const toggleKeyPose = useRecordingStore((s) => s.toggleKeyPose);

  const threshold = useSettingsStore((s) => s.threshold);
  const mirrorCamera = useSettingsStore((s) => s.mirrorCamera);
  const ws = useAudioStore((s) => s.ws);
  const regions = useAudioStore((s) => s.regions);
  const pause = useAudioStore((s) => s.pause);

  const selectedTake = takes.find((t) => t.id === selectedTakeId) ?? null;
  const takeIndex = takes.findIndex((t) => t.id === selectedTakeId);
  const keyPoses = selectedTake?.keyPoses ?? [];

  const [editedFrames, setEditedFrames] = useState<RecordedFrame[]>([]);
  const [frameIndex, setFrameIndex] = useState(0);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [showPrevFrame, setShowPrevFrame] = useState(false);
  const [tool, setTool] = useState<EditorTool>("drag");
  const [hasUnsavedEdits, setHasUnsavedEdits] = useState(false);

  const lastTakeIdRef = useRef<string | null>(null);
  const isSeekingFromWaveSurferRef = useRef(false);

  // Stop any audio playback when entering editor
  useEffect(() => {
    pause();
  }, [pause]);

  // Initialize edit copy whenever selected take changes
  useEffect(() => {
    if (!selectedTake) return;
    if (lastTakeIdRef.current === selectedTake.id) return;
    lastTakeIdRef.current = selectedTake.id;

    const cloned = selectedTake.frames.map((f) => ({
      ...f,
      keypoints: [...f.keypoints] as Keypoints,
    }));
    setEditedFrames(cloned);
    setFrameIndex(0);
    setActiveIndex(null);
    setTool("drag");
    setHasUnsavedEdits(false);
  }, [selectedTake]);

  const { isPlaying, interpolatedKeypoints, startPlayback, stopPlayback } =
    useTakePlayback({
      frames: editedFrames,
      threshold,
      onFrameChange: setFrameIndex,
    });

  const currentFrame = editedFrames[frameIndex];
  const prevFrame = frameIndex > 0 ? editedFrames[frameIndex - 1] : null;
  const frameCount = editedFrames.length;

  const displayKeypoints =
    isPlaying && interpolatedKeypoints
      ? interpolatedKeypoints
      : currentFrame?.keypoints;

  // WaveSurfer cursor sync when user clicks or drags waveform
  useEffect(() => {
    if (!ws) return;

    const updateFromTime = (time: number) => {
      if (isPlaying) stopPlayback();
      if (editedFrames.length === 0) return;
      const closest = findClosestFrameIndex(editedFrames, time);
      isSeekingFromWaveSurferRef.current = true;
      setFrameIndex(closest);
    };

    const handleInteraction = (newTime: number) => updateFromTime(newTime);
    const handleDragStart = (relativeX: number) => {
      const duration = ws.getDuration() || 0;
      updateFromTime(relativeX * duration);
    };
    const handleDragEnd = () => {
      isSeekingFromWaveSurferRef.current = false;
    };

    const unsubInteraction = ws.on("interaction", handleInteraction);
    const unsubDragStart = ws.on("dragstart", handleDragStart);
    const unsubDragEnd = ws.on("dragend", handleDragEnd);

    return () => {
      unsubInteraction();
      unsubDragStart();
      unsubDragEnd();
    };
  }, [ws, isPlaying, stopPlayback, editedFrames]);

  // WaveSurfer region clicked: seek to that frame
  useEffect(() => {
    if (!regions) return;

    const handleRegionClick = (reg: { start: number }) => {
      if (isPlaying) stopPlayback();
      if (editedFrames.length === 0) return;
      const closest = findClosestFrameIndex(editedFrames, reg.start);
      isSeekingFromWaveSurferRef.current = false;
      setFrameIndex(closest);
    };

    const unsubClick = regions.on("region-clicked", handleRegionClick);
    return () => {
      unsubClick();
    };
  }, [regions, isPlaying, stopPlayback, editedFrames]);

  // WaveSurfer cursor seek when scrubbing editor UI
  useEffect(() => {
    if (isPlaying || !currentFrame || !ws) return;
    if (isSeekingFromWaveSurferRef.current) {
      isSeekingFromWaveSurferRef.current = false;
      return;
    }
    ws.setTime(currentFrame.audioTimestamp);
  }, [isPlaying, currentFrame, ws]);

  // Keypoint manipulation handlers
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
      setHasUnsavedEdits(true);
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
      setHasUnsavedEdits(true);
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
      setActiveIndex((prev) => (prev === index ? null : prev));
      setHasUnsavedEdits(true);
    },
    [frameIndex],
  );

  // Keyboard shortcut: Delete or Backspace to remove selected keypoint
  useEffect(() => {
    if (!selectedTakeId || activeIndex === null) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement instanceof HTMLInputElement ||
        document.activeElement instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        handleKeypointRemove(activeIndex);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedTakeId, activeIndex, handleKeypointRemove]);

  // Key pose toggle
  const isCurrentFrameSelected = keyPoses.some(
    (p) => p.frameIndex === frameIndex,
  );

  const handleTogglePose = () => {
    if (!selectedTakeId || !currentFrame) return;
    toggleKeyPose(selectedTakeId, {
      frameIndex,
      audioTimestamp: currentFrame.audioTimestamp,
      keypoints: currentFrame.keypoints,
    });
  };

  const handleSave = useCallback(() => {
    if (!selectedTakeId) return;
    stopPlayback();
    updateTakeFrames(selectedTakeId, editedFrames);
    setHasUnsavedEdits(false);
  }, [selectedTakeId, editedFrames, updateTakeFrames, stopPlayback]);

  const handleBack = useCallback(() => {
    stopPlayback();
    if (hasUnsavedEdits && selectedTakeId) {
      updateTakeFrames(selectedTakeId, editedFrames);
    }
    selectTake(null);
  }, [
    stopPlayback,
    hasUnsavedEdits,
    selectedTakeId,
    updateTakeFrames,
    editedFrames,
    selectTake,
  ]);

  if (!selectedTake || !currentFrame) return null;

  const durationSec =
    editedFrames.length > 0
      ? (
          editedFrames[editedFrames.length - 1].audioTimestamp -
          editedFrames[0].audioTimestamp
        ).toFixed(1)
      : "0.0";

  return (
    <section className="flex flex-col gap-4" aria-label="Key Pose Editor">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="outline" size={"icon"} onClick={handleBack}>
            <ArrowLeft className="size-4" />
          </Button>

          <div className="flex items-center gap-2">
            <h2 className="font-semibold text-base sm:text-lg">
              Take {takeIndex + 1}
            </h2>
            <Badge variant="secondary" className="font-mono text-xs">
              {frameCount} frames
            </Badge>
            <Badge variant="outline" className="font-mono text-xs">
              {durationSec}s
            </Badge>
            {keyPoses.length > 0 && (
              <Badge variant="default" className="font-mono text-xs">
                {keyPoses.length} key {keyPoses.length === 1 ? "pose" : "poses"}
              </Badge>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {hasUnsavedEdits && (
            <span className="text-muted-foreground text-xs italic">
              Unsaved skeleton edits
            </span>
          )}
          <Button onClick={handleSave} disabled={!hasUnsavedEdits}>
            <Save className="size-4" />
            Save Changes
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          {/* ── Frame scrubber bar ── */}
          <div className="flex flex-wrap items-center gap-3">
            <Button
              size="icon"
              onClick={() => {
                if (isPlaying) {
                  stopPlayback();
                } else {
                  startPlayback(frameIndex);
                }
              }}
              aria-label={isPlaying ? "Stop playback" : "Play choreography"}
            >
              {isPlaying ? (
                <Pause className="size-4" />
              ) : (
                <Play className="size-4" />
              )}
            </Button>

            <Button
              size="icon"
              variant="outline"
              disabled={frameIndex === 0 || isPlaying}
              onClick={() => {
                isSeekingFromWaveSurferRef.current = false;
                setFrameIndex((i) => Math.max(0, i - 1));
              }}
            >
              <ChevronLeft className="size-4" />
            </Button>

            <Slider
              min={0}
              max={Math.max(0, frameCount - 1)}
              step={1}
              value={[frameIndex]}
              onValueChange={(val) => {
                if (!isPlaying) {
                  isSeekingFromWaveSurferRef.current = false;
                  setFrameIndex(Array.isArray(val) ? val[0] : val);
                }
              }}
              disabled={isPlaying}
              className="flex-1"
              aria-label="Frame scrubber"
            />

            <Button
              size="icon"
              variant="outline"
              disabled={frameIndex >= frameCount - 1 || isPlaying}
              onClick={() => {
                isSeekingFromWaveSurferRef.current = false;
                setFrameIndex((i) => Math.min(frameCount - 1, i + 1));
              }}
            >
              <ChevronRight className="size-4" />
            </Button>

            <span className="shrink-0 font-mono text-muted-foreground text-xs tabular-nums">
              {frameIndex + 1} / {frameCount}
            </span>
            <span className="shrink-0 font-mono text-muted-foreground text-xs tabular-nums">
              {currentFrame.audioTimestamp.toFixed(2)}s
            </span>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-4 lg:flex-row">
            {/* Left Column: Skeleton Editor */}
            <div className="relative">
              <EditorCanvas
                keypoints={displayKeypoints ?? currentFrame.keypoints}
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

              {/* Key pose checkbox — top-right corner overlay */}
              <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5 p-1 md:right-12 lg:right-2.5">
                <Checkbox
                  id="key-pose-checkbox-overlay"
                  checked={isCurrentFrameSelected}
                  onCheckedChange={handleTogglePose}
                />
                <Label
                  htmlFor="key-pose-checkbox-overlay"
                  className="cursor-pointer select-none font-medium text-white text-xs"
                >
                  Key pose
                </Label>
              </div>
            </div>

            {/* Right Column: Skeleton Inspector */}
            <aside className="flex max-w-sm flex-1 flex-col gap-3 border border-border p-3">
              {/* Skeleton Inspector Header */}
              <div className="flex items-center justify-between gap-2 border-border border-b pb-2">
                <span className="font-medium text-xs">Skeleton Inspector</span>
                <div
                  className="flex items-center gap-1.5"
                  title="Show previous frame ghost pose and movement vectors"
                >
                  <Label
                    htmlFor="show-prev-frame-toggle"
                    className="flex cursor-pointer items-center gap-1 font-medium text-[11px] text-muted-foreground"
                  >
                    <Layers className="size-3.5" />
                    Prev pose
                  </Label>
                  <Switch
                    id="show-prev-frame-toggle"
                    checked={showPrevFrame}
                    onCheckedChange={setShowPrevFrame}
                    className="origin-right scale-75 cursor-pointer"
                  />
                </div>
              </div>

              {/* Tool Mode: Drag vs Remove */}
              <ToggleGroup
                variant="outline"
                aria-label="Keypoint edit mode"
                value={[tool]}
                onValueChange={(val) => val[0] && setTool(val[0] as EditorTool)}
              >
                <ToggleGroupItem value="drag">
                  <Move className="size-4" />
                  Drag
                </ToggleGroupItem>
                <ToggleGroupItem
                  value="remove"
                  className="focus-visible:border-destructive/40 focus-visible:ring-destructive/20 data-[pressed]:border-destructive/40 data-[pressed]:bg-destructive/10 data-[pressed]:text-destructive hover:data-[pressed]:bg-destructive/20 dark:data-[pressed]:bg-destructive/20 dark:focus-visible:ring-destructive/40 dark:hover:data-[pressed]:bg-destructive/30"
                >
                  <Trash2 className="size-4" />
                  Remove
                </ToggleGroupItem>
              </ToggleGroup>

              {/* Skeleton inspector SVG diagram */}
              <SkeletonInspector
                keypoints={currentFrame.keypoints}
                threshold={threshold}
                mirror={mirrorCamera}
                tool={tool}
                activeIndex={activeIndex}
                onSelectKeypoint={setActiveIndex}
                onKeypointRemove={handleKeypointRemove}
              />
            </aside>
          </div>

          {/* Key Poses */}
          <div className="flex-1">
            {keyPoses.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-md border border-border/70 border-dashed px-4 py-6 text-center">
                <p className="text-muted-foreground text-xs">
                  No key poses selected yet for this take.
                </p>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {keyPoses.map((pose, idx) => {
                  const isCurrent = pose.frameIndex === frameIndex;
                  return (
                    <div
                      key={pose.frameIndex}
                      role="button"
                      tabIndex={0}
                      className={cn(
                        "group relative flex cursor-pointer flex-col items-center rounded-lg border p-1.5 transition-all",
                        isCurrent
                          ? "border-primary bg-primary/10 shadow-sm ring-2 ring-primary/40"
                          : "border-border bg-card hover:border-primary/60 hover:shadow-xs",
                      )}
                      onClick={() => {
                        stopPlayback();
                        isSeekingFromWaveSurferRef.current = false;
                        setFrameIndex(pose.frameIndex);
                        ws?.setTime(pose.audioTimestamp);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          stopPlayback();
                          isSeekingFromWaveSurferRef.current = false;
                          setFrameIndex(pose.frameIndex);
                          ws?.setTime(pose.audioTimestamp);
                        }
                      }}
                      title={`Go to key pose P${idx + 1} at ${pose.audioTimestamp.toFixed(2)}s`}
                    >
                      <span className="absolute top-1.5 left-1.5 z-10 rounded bg-black/80 px-1 py-0.2 font-bold font-mono text-[9px] text-white shadow">
                        P{idx + 1}
                      </span>
                      <PoseThumbnail
                        keypoints={pose.keypoints}
                        width={96}
                        height={72}
                        threshold={threshold}
                        mirror={mirrorCamera}
                      />
                      <div className="mt-1 flex w-full items-center justify-between px-0.5">
                        <span className="font-mono text-[10px] text-muted-foreground">
                          {pose.audioTimestamp.toFixed(2)}s
                        </span>
                        <span className="font-mono text-[9px] text-muted-foreground/70">
                          F{pose.frameIndex + 1}
                        </span>
                      </div>

                      {/* Remove button — appears on hover */}
                      <Button
                        variant={"destructive"}
                        size={"icon-xs"}
                        className="absolute bottom-1 left-1/2 hidden -translate-x-1/2 group-hover:flex"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (selectedTakeId) {
                            removeKeyPose(selectedTakeId, pose.frameIndex);
                          }
                        }}
                        aria-label="Remove key pose"
                      >
                        <Trash2 className="size-3" />
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </CardContent>
        <CardFooter className="justify-end">
          <Button>
            <Upload />
            Upload
          </Button>
        </CardFooter>
      </Card>
    </section>
  );
}
