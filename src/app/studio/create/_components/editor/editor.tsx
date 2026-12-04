"use client";

import { useCallback, useEffect, useMemo } from "react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import type { RecordedFrame } from "@/lib/choreography";
import { useAudioStore } from "../../_lib/useAudioStore";
import {
  areFramesEqual,
  useEditingStore,
  useTemporalEditingStore,
} from "../../_lib/useEditingStore";
import { useRecordingStore } from "../../_lib/useRecordingStore";
import { EditorHeader } from "./editor-header";
import { KeyposesFooter } from "./keyposes-footer";
import { PoseCanvas } from "./pose-canvas";
import { ScrubberBar } from "./scrubber-bar";
import { SkeletonInspector } from "./skeleton-inspector";

export const Editor = () => {
  const take = useRecordingStore((s) => s.take);
  const deleteTake = useRecordingStore((s) => s.deleteTake);
  const updateTakeFrames = useRecordingStore((s) => s.updateTakeFrames);
  const toggleKeyPose = useRecordingStore((s) => s.toggleKeyPose);
  const removeKeyPose = useRecordingStore((s) => s.removeKeyPose);
  const setStage = useRecordingStore((s) => s.setStage);

  const ws = useAudioStore((s) => s.ws);
  const isPlaying = useAudioStore((s) => s.isPlaying);
  const play = useAudioStore((s) => s.play);
  const pause = useAudioStore((s) => s.pause);

  const frames = useEditingStore((s) => s.frames);
  const committedFrames = useEditingStore((s) => s.committedFrames);
  const frameIndex = useEditingStore((s) => s.frameIndex);
  const setFrameIndex = useEditingStore((s) => s.setFrameIndex);
  const stepFrame = useEditingStore((s) => s.stepFrame);
  const setActiveIndex = useEditingStore((s) => s.setActiveIndex);
  const markCommitted = useEditingStore((s) => s.markCommitted);

  const pastCount = useTemporalEditingStore((s) => s.pastStates.length);
  const futureCount = useTemporalEditingStore((s) => s.futureStates.length);

  // Pause audio on mount & initialize editing session whenever active take changes
  const takeId = take?.id;
  useEffect(() => {
    useAudioStore.getState().ws?.pause();
    const currentTake = useRecordingStore.getState().take;
    if (!takeId || !currentTake) return;
    useEditingStore.getState().init(currentTake.frames);
    return () => {
      useEditingStore.getState().reset();
    };
  }, [takeId]);

  const seekWaveSurfer = useCallback(
    (time: number) => {
      if (!ws) return;
      ws.setTime(Math.max(0, time));
    },
    [ws],
  );

  const seekToFrame = useCallback(
    (index: number) => {
      if (frames.length === 0) return;
      const clamped = Math.max(0, Math.min(frames.length - 1, index));
      if (isPlaying) {
        pause();
      }
      setFrameIndex(clamped);
      seekWaveSurfer(frames[clamped].audioTimestamp);
    },
    [frames, isPlaying, pause, setFrameIndex, seekWaveSurfer],
  );

  const handleTogglePlay = useCallback(() => {
    if (frames.length === 0) return;

    if (isPlaying) {
      pause();
      return;
    }

    const startIndex = frameIndex >= frames.length - 1 ? 0 : frameIndex;
    if (startIndex !== frameIndex) {
      setFrameIndex(startIndex);
    }
    setActiveIndex(null);
    seekWaveSurfer(frames[startIndex].audioTimestamp);
    play();
  }, [
    frames,
    isPlaying,
    frameIndex,
    pause,
    play,
    setFrameIndex,
    setActiveIndex,
    seekWaveSurfer,
  ]);

  // Drive active frame during playback and stop audio when recorded take finishes
  useEffect(() => {
    if (!isPlaying || !ws || frames.length === 0) return;

    const endTime = frames[frames.length - 1].audioTimestamp;
    let rafId = 0;

    const tick = () => {
      const currentTime = ws.getCurrentTime();

      if (currentTime >= endTime) {
        ws.pause();
        ws.setTime(endTime);
        setFrameIndex(frames.length - 1);
        return;
      }

      const nextIndex = findFrameIndexForTime(frames, currentTime);
      if (nextIndex !== useEditingStore.getState().frameIndex) {
        setFrameIndex(nextIndex);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, ws, frames, setFrameIndex]);

  // Sync active frame only on direct user waveform interactions (click / drag)
  useEffect(() => {
    if (!ws || frames.length === 0) return;

    const syncFromWaveform = (time: number) => {
      const nextIndex = findFrameIndexForTime(frames, time);
      setFrameIndex(nextIndex);
    };

    return ws.on("interaction", syncFromWaveform);
  }, [ws, frames, setFrameIndex]);

  const handleUndo = useCallback(() => {
    useEditingStore.temporal.getState().undo();
  }, []);

  const handleRedo = useCallback(() => {
    useEditingStore.temporal.getState().redo();
  }, []);

  const isDirty = useMemo(
    () => !areFramesEqual(frames, committedFrames),
    [frames, committedFrames],
  );

  const handleSave = useCallback(() => {
    if (!isDirty) return;
    if (isPlaying) pause();
    updateTakeFrames(frames);
    markCommitted();
    toast.success("Keypoint changes saved");
  }, [isDirty, isPlaying, pause, frames, updateTakeFrames, markCommitted]);

  const handlePreview = useCallback(() => {
    if (isPlaying) pause();
    if (isDirty) {
      updateTakeFrames(frames);
      markCommitted();
    }
    setStage("preview");
  }, [
    isPlaying,
    pause,
    isDirty,
    updateTakeFrames,
    frames,
    markCommitted,
    setStage,
  ]);

  const handleDiscard = useCallback(() => {
    pause();
    deleteTake();
  }, [pause, deleteTake]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable ||
          target.closest("[role='dialog']"))
      ) {
        return;
      }

      const mod = e.metaKey || e.ctrlKey;

      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }

      if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (e.key === "Escape") {
        setActiveIndex(null);
        return;
      }

      if (e.code === "Space") {
        if (target?.tagName === "BUTTON") return;
        e.preventDefault();
        handleTogglePlay();
        return;
      }

      if (e.key === "ArrowLeft" && !isPlaying) {
        e.preventDefault();
        const prevIdx = Math.max(0, useEditingStore.getState().frameIndex - 1);
        stepFrame(-1);
        if (frames[prevIdx]) seekWaveSurfer(frames[prevIdx].audioTimestamp);
        return;
      }

      if (e.key === "ArrowRight" && !isPlaying) {
        e.preventDefault();
        const maxIdx = Math.max(0, frames.length - 1);
        const nextIdx = Math.min(
          maxIdx,
          useEditingStore.getState().frameIndex + 1,
        );
        stepFrame(1);
        if (frames[nextIdx]) seekWaveSurfer(frames[nextIdx].audioTimestamp);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    frames,
    isPlaying,
    stepFrame,
    seekWaveSurfer,
    setActiveIndex,
    handleTogglePlay,
    handleUndo,
    handleRedo,
  ]);

  if (!take) return null;

  const activeFrame = frames[frameIndex] ?? null;
  const prevFrame = frameIndex > 0 ? (frames[frameIndex - 1] ?? null) : null;
  const activeSnapshot = take.snapshots[frameIndex] ?? null;
  const nextSnapshot = take.snapshots[frameIndex + 1] ?? null;
  const keyPoses = take.keyPoses ?? [];
  const isCurrentKeyPose = keyPoses.some((kp) => kp.frameIndex === frameIndex);

  const durationSec =
    frames.length > 0
      ? (
          frames[frames.length - 1].audioTimestamp - frames[0].audioTimestamp
        ).toFixed(1)
      : "0.0";

  const handleToggleCurrentKeyPose = () => {
    if (!activeFrame) return;
    toggleKeyPose({
      frameIndex,
      audioTimestamp: activeFrame.audioTimestamp,
      keypoints: activeFrame.keypoints,
    });
  };

  return (
    <section className="flex flex-col gap-4" aria-label="Recorded Take Editor">
      {/* Header Bar */}
      <EditorHeader
        framesCount={frames.length}
        durationSec={durationSec}
        keyPosesCount={keyPoses.length}
        canUndo={pastCount > 0}
        canRedo={futureCount > 0}
        isDirty={isDirty}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onSave={handleSave}
        onPreview={handlePreview}
        onDiscard={handleDiscard}
      />

      {/* Main Card */}
      <Card>
        <ScrubberBar
          frameIndex={frameIndex}
          framesCount={frames.length}
          currentTimestamp={activeFrame?.audioTimestamp ?? 0}
          isPlaying={isPlaying}
          onTogglePlay={handleTogglePlay}
          onPrevFrame={() => seekToFrame(frameIndex - 1)}
          onNextFrame={() => seekToFrame(frameIndex + 1)}
          onSeekFrame={seekToFrame}
        />

        {/* Workspace (Canvas + Inspector) */}
        <CardContent className="space-y-4">
          <div className="flex flex-col items-center gap-4 lg:flex-row lg:items-start">
            <PoseCanvas
              keypoints={activeFrame?.keypoints ?? null}
              prevKeypoints={prevFrame?.keypoints ?? null}
              snapshot={activeSnapshot}
              nextSnapshot={nextSnapshot}
              isKeyPose={isCurrentKeyPose}
              onToggleKeyPose={handleToggleCurrentKeyPose}
            />
            <SkeletonInspector keypoints={activeFrame?.keypoints ?? null} />
          </div>
        </CardContent>

        {/* Key Pose Shelf */}
        <KeyposesFooter
          keyPoses={keyPoses}
          activeFrameIndex={frameIndex}
          onSelectFrame={seekToFrame}
          onRemoveKeyPose={removeKeyPose}
        />
      </Card>
    </section>
  );
};

function findFrameIndexForTime(
  frames: readonly RecordedFrame[],
  time: number,
): number {
  if (frames.length <= 1) return 0;
  if (time <= frames[0].audioTimestamp) return 0;

  const lastIdx = frames.length - 1;
  if (time >= frames[lastIdx].audioTimestamp) return lastIdx;

  let low = 0;
  let high = lastIdx;
  let match = 0;

  while (low <= high) {
    const mid = (low + high) >> 1;
    if (frames[mid].audioTimestamp <= time) {
      match = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  return match;
}
