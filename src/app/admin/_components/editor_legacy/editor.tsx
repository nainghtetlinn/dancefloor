"use client";

import {
  ChevronLeft,
  ChevronRight,
  Layers,
  Move,
  Pause,
  Play,
  Redo2,
  Save,
  Trash2,
  Undo2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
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
import { useSettingsStore } from "@/stores/useSettingsStore";
import { useAudioStore } from "../../lib/useAudioStore";
import {
  type RecordedFrame,
  useRecordingStore,
} from "../../lib/useRecordingStore";
import type { EditorTool } from "./constants";
import { EditorCanvas } from "./EditorCanvas";
import { KeyPoseShelf } from "./KeyPoseShelf";
import { SkeletonInspector } from "./SkeletonInspector";
import { TakeEditorSession } from "./take-editor-session";
import { useTakeEditorSession } from "./useTakeEditorSession";
import { useTakePlayback } from "./useTakePlayback";

function findClosestFrameIndex(
  frames: readonly RecordedFrame[],
  time: number,
): number {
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

export function Editor() {
  const take = useRecordingStore((s) => s.take);
  const updateTakeFrames = useRecordingStore((s) => s.updateTakeFrames);
  const deleteTake = useRecordingStore((s) => s.deleteTake);
  const removeKeyPose = useRecordingStore((s) => s.removeKeyPose);
  const toggleKeyPose = useRecordingStore((s) => s.toggleKeyPose);

  const threshold = useSettingsStore((s) => s.threshold);
  const mirrorCamera = useSettingsStore((s) => s.mirrorCamera);

  const keyPoses = take?.keyPoses ?? [];

  // ── Take Editor Session ───────────────────────────────────────
  const session = useMemo(() => {
    if (!take) return null;
    return new TakeEditorSession(take.frames);
  }, [take]);

  useTakeEditorSession(session);

  const [showPrevFrame, setShowPrevFrame] = useState(false);

  // Pause audio on mount
  useEffect(() => {
    useAudioStore.getState().ws?.pause();
  }, []);

  // Auto-commit dirty session on unmount
  useEffect(() => {
    return () => {
      if (session?.isDirty) {
        const committed = session.commit();
        updateTakeFrames(committed);
      }
    };
    // We intentionally only run this on unmount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const currentFrame = session?.currentFrame ?? null;
  const frameCount = session?.frameCount ?? 0;

  const handleFrameChange = useCallback(
    (index: number) => {
      session?.setFrameIndex(index);
    },
    [session],
  );

  const {
    isPlaying,
    frameIndex: playbackFrameIndex,
    interpolatedKeypoints,
    startPlayback,
    stopPlayback,
  } = useTakePlayback({
    frames: (session?.frames as RecordedFrame[]) ?? [],
    threshold,
    onFrameChange: handleFrameChange,
  });

  const currentFrameIndex = isPlaying
    ? playbackFrameIndex
    : (session?.frameIndex ?? 0);

  const activeFrame =
    session && currentFrameIndex < session.frameCount
      ? session.frames[currentFrameIndex]
      : currentFrame;

  const prevFrame =
    session && currentFrameIndex > 0
      ? session.frames[currentFrameIndex - 1]
      : null;

  const displayKeypoints =
    isPlaying && interpolatedKeypoints
      ? interpolatedKeypoints
      : activeFrame?.keypoints;

  // ── Seek helpers ──────────────────────────────────────────────
  const seekToFrame = useCallback(
    (targetIndex: number) => {
      if (!session) return;
      const clamped = Math.max(
        0,
        Math.min(session.frameCount - 1, targetIndex),
      );
      session.setFrameIndex(clamped);
      const targetFrame = session.frames[clamped];
      if (targetFrame) {
        useAudioStore.getState().ws?.setTime(targetFrame.audioTimestamp);
      }
    },
    [session],
  );

  // ── Keyboard shortcuts ────────────────────────────────────────
  useEffect(() => {
    if (!session) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement instanceof HTMLInputElement ||
        document.activeElement instanceof HTMLTextAreaElement
      ) {
        return;
      }

      // Undo / Redo
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) {
          session.redo();
        } else {
          session.undo();
        }
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        session.redo();
        return;
      }

      // Frame stepping
      if (e.key === "ArrowLeft" && !isPlaying) {
        e.preventDefault();
        seekToFrame(currentFrameIndex - 1);
        return;
      }
      if (e.key === "ArrowRight" && !isPlaying) {
        e.preventDefault();
        seekToFrame(currentFrameIndex + 1);
        return;
      }

      // Delete keypoint
      if (
        (e.key === "Delete" || e.key === "Backspace") &&
        session.activeIndex !== null
      ) {
        e.preventDefault();
        session.removeKeypoint(session.activeIndex);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [session, isPlaying, currentFrameIndex, seekToFrame]);

  // ── Key pose toggle ───────────────────────────────────────────
  const isCurrentFrameSelected = keyPoses.some(
    (p) => p.frameIndex === currentFrameIndex,
  );

  const handleTogglePose = () => {
    if (!activeFrame) return;
    toggleKeyPose({
      frameIndex: currentFrameIndex,
      audioTimestamp: activeFrame.audioTimestamp,
      keypoints: activeFrame.keypoints,
    });
  };

  // ── Save ──────────────────────────────────────────────────────
  const handleSave = useCallback(() => {
    if (!session) return;
    stopPlayback();
    const committed = session.commit();
    updateTakeFrames(committed);
  }, [session, updateTakeFrames, stopPlayback]);

  // ── Duration badge ────────────────────────────────────────────
  const durationSec =
    session && session.frameCount > 0
      ? (
          session.frames[session.frameCount - 1].audioTimestamp -
          session.frames[0].audioTimestamp
        ).toFixed(1)
      : "0.0";

  if (!take || !session) return null;

  return (
    <section className="flex flex-col gap-4" aria-label="Recorded Take Editor">
      {/* ── Header Bar ── */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Left: Take metadata */}
        <div className="flex items-center gap-2">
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

        {/* Right: History controls + Save + Discard */}
        <div className="flex items-center gap-2">
          {session.isDirty && (
            <span className="text-muted-foreground text-xs italic">
              Unsaved edits
            </span>
          )}

          <Button
            variant="outline"
            size="icon"
            onClick={() => session.undo()}
            disabled={!session.canUndo}
            title="Undo (Ctrl+Z)"
            aria-label="Undo skeleton edit"
          >
            <Undo2 className="size-4" />
          </Button>

          <Button
            variant="outline"
            size="icon"
            onClick={() => session.redo()}
            disabled={!session.canRedo}
            title="Redo (Ctrl+Shift+Z)"
            aria-label="Redo skeleton edit"
          >
            <Redo2 className="size-4" />
          </Button>

          <Button onClick={handleSave} disabled={!session.isDirty}>
            <Save className="size-4" />
            Save
          </Button>

          <Button
            variant="destructive"
            size="icon"
            onClick={() => {
              stopPlayback();
              deleteTake();
            }}
            title="Discard take and re-record"
            aria-label="Discard take"
          >
            <Trash2 className="size-4" />
          </Button>
        </div>
      </div>

      {/* ── Main Card ── */}
      <Card>
        {/* ── Playback Scrubber Bar ── */}
        <CardHeader>
          <div className="flex flex-wrap items-center gap-3">
            {/* Play/Pause */}
            <Button
              size="icon"
              onClick={() => {
                if (isPlaying) {
                  stopPlayback();
                } else {
                  startPlayback(currentFrameIndex);
                }
              }}
              aria-label={isPlaying ? "Pause playback" : "Play take"}
            >
              {isPlaying ? (
                <Pause className="size-4" />
              ) : (
                <Play className="size-4" />
              )}
            </Button>

            {/* Prev frame */}
            <Button
              size="icon"
              variant="outline"
              disabled={currentFrameIndex === 0 || isPlaying}
              onClick={() => seekToFrame(currentFrameIndex - 1)}
              aria-label="Previous frame"
            >
              <ChevronLeft className="size-4" />
            </Button>

            {/* Frame scrubber */}
            <Slider
              min={0}
              max={Math.max(0, frameCount - 1)}
              step={1}
              value={[currentFrameIndex]}
              onValueChange={(val) => {
                if (!isPlaying) {
                  const newIdx = Array.isArray(val) ? val[0] : val;
                  seekToFrame(newIdx);
                }
              }}
              disabled={isPlaying}
              className="flex-1"
              aria-label="Frame scrubber"
            />

            {/* Next frame */}
            <Button
              size="icon"
              variant="outline"
              disabled={currentFrameIndex >= frameCount - 1 || isPlaying}
              onClick={() => seekToFrame(currentFrameIndex + 1)}
              aria-label="Next frame"
            >
              <ChevronRight className="size-4" />
            </Button>

            {/* Counters */}
            <span className="shrink-0 font-mono text-muted-foreground text-xs tabular-nums">
              {currentFrameIndex + 1} / {frameCount}
            </span>
            <span className="shrink-0 font-mono text-muted-foreground text-xs tabular-nums">
              {activeFrame ? activeFrame.audioTimestamp.toFixed(2) : "0.00"}s
            </span>
          </div>
        </CardHeader>

        {/* ── Workspace (Canvas + Inspector) ── */}
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-4 lg:flex-row">
            {/* Left Column: Skeleton Inspector */}
            <aside className="flex max-w-sm flex-1 flex-col gap-3 border border-border p-3">
              {/* Inspector Header */}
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

              {/* Tool Mode Toggle */}
              <ToggleGroup
                variant="outline"
                aria-label="Keypoint edit mode"
                value={[session.tool]}
                onValueChange={(val) =>
                  val[0] && session.setTool(val[0] as EditorTool)
                }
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

              {/* Skeleton SVG Inspector */}
              <SkeletonInspector
                session={session}
                threshold={threshold}
                mirror={mirrorCamera}
              />
            </aside>

            {/* Right Column: Interactive Canvas */}
            <div className="relative flex-1">
              <EditorCanvas
                session={session}
                displayKeypoints={displayKeypoints}
                prevKeypoints={prevFrame?.keypoints}
                showPrevFrame={showPrevFrame}
                threshold={threshold}
                mirror={mirrorCamera}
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
          </div>
        </CardContent>

        {/* ── Key Pose Shelf ── */}
        <CardFooter className="flex-col items-start gap-2">
          <span className="font-medium text-xs">Key Poses</span>
          <KeyPoseShelf
            keyPoses={keyPoses}
            currentFrameIndex={currentFrameIndex}
            threshold={threshold}
            mirror={mirrorCamera}
            onSeek={(frameIndex) => {
              stopPlayback();
              seekToFrame(frameIndex);
            }}
            onRemove={removeKeyPose}
          />
        </CardFooter>
      </Card>
    </section>
  );
}
