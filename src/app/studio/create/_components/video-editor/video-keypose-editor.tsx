"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { type ModelVariant, useMoveNetStore } from "@/stores/useMoveNetStore";
import { useSettingsStore } from "@/stores/useSettingsStore";
import {
  type EditorKeyPose,
  useTemporalVideoTrackStore,
  useVideoTrackStore,
} from "../../_lib/useVideoTrackStore";
import {
  detectPoseAtTimestamp,
  detectPosesBatch,
  seekVideoToTimestamp,
} from "../../_lib/video-pose-detection";
import { VideoEditorHeader } from "./video-editor-header";
import { VideoKeyposesFooter } from "./video-keyposes-footer";
import { VideoPoseCanvas } from "./video-pose-canvas";
import { VideoSkeletonInspector } from "./video-skeleton-inspector";
import { VideoTimelineBar } from "./video-timeline-bar";

interface VideoKeyposeEditorProps {
  onBackToUpload: () => void;
  onContinueToPreview?: () => void;
}

export function VideoKeyposeEditor({
  onBackToUpload,
  onContinueToPreview,
}: VideoKeyposeEditorProps) {
  const videoUrl = useVideoTrackStore((s) => s.videoUrl);
  const duration = useVideoTrackStore((s) => s.duration);
  const videoWidth = useVideoTrackStore((s) => s.videoWidth);
  const videoHeight = useVideoTrackStore((s) => s.videoHeight);
  const keyPoses = useVideoTrackStore((s) => s.keyPoses);
  const selectedKeyPoseId = useVideoTrackStore((s) => s.selectedKeyPoseId);
  const detectingPoseIds = useVideoTrackStore((s) => s.detectingPoseIds);
  const isDetectingAll = useVideoTrackStore((s) => s.isDetectingAll);

  const addKeyPose = useVideoTrackStore((s) => s.addKeyPose);
  const removeKeyPose = useVideoTrackStore((s) => s.removeKeyPose);
  const selectKeyPose = useVideoTrackStore((s) => s.selectKeyPose);
  const attachKeypoints = useVideoTrackStore((s) => s.attachKeypoints);
  const setActiveKeypointIndex = useVideoTrackStore(
    (s) => s.setActiveKeypointIndex,
  );
  const startDetectingPose = useVideoTrackStore((s) => s.startDetectingPose);
  const finishDetectingPose = useVideoTrackStore((s) => s.finishDetectingPose);
  const setDetectingAll = useVideoTrackStore((s) => s.setDetectingAll);
  const setDetectionError = useVideoTrackStore((s) => s.setDetectionError);

  const pastCount = useTemporalVideoTrackStore((s) => s.pastStates.length);
  const futureCount = useTemporalVideoTrackStore((s) => s.futureStates.length);

  const preferredModel = useSettingsStore((s) => s.moveNetModel);
  const isModelLoading = useMoveNetStore((s) => s.isLoading);
  const loadModel = useMoveNetStore((s) => s.loadModel);
  const detectFrame = useMoveNetStore((s) => s.detectFrame);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  const selectedIndex = useMemo(() => {
    if (!selectedKeyPoseId) return -1;
    return keyPoses.findIndex((p) => p.id === selectedKeyPoseId);
  }, [keyPoses, selectedKeyPoseId]);

  const selectedPose = selectedIndex >= 0 ? keyPoses[selectedIndex] : null;
  const prevPose = selectedIndex > 0 ? keyPoses[selectedIndex - 1] : null;
  const pendingPoses = useMemo(
    () => keyPoses.filter((p) => p.keypoints === null),
    [keyPoses],
  );

  // Warm MoveNet in background when Step 2 mounts
  useEffect(() => {
    const variant: ModelVariant = preferredModel ?? "lightning";
    void loadModel(variant);
  }, [preferredModel, loadModel]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  // Keep React playback state synced with the <video> element
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !videoUrl) return;

    setCurrentTime(video.currentTime || 0);
    setIsPlaying(!video.paused);

    const onPlay = () => setIsPlaying(true);
    const onPause = () => {
      setIsPlaying(false);
      setCurrentTime(video.currentTime || 0);
    };
    const onEnded = () => {
      setIsPlaying(false);
      setCurrentTime(video.currentTime || 0);
    };
    const onSeeked = () => {
      setCurrentTime(video.currentTime || 0);
    };
    const onTimeUpdate = () => {
      setCurrentTime(video.currentTime || 0);
    };

    video.addEventListener("play", onPlay);
    video.addEventListener("pause", onPause);
    video.addEventListener("ended", onEnded);
    video.addEventListener("seeked", onSeeked);
    video.addEventListener("timeupdate", onTimeUpdate);

    return () => {
      video.removeEventListener("play", onPlay);
      video.removeEventListener("pause", onPause);
      video.removeEventListener("ended", onEnded);
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("timeupdate", onTimeUpdate);
    };
  }, [videoUrl]);

  // Smooth rAF clock while video is playing
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    const tick = () => {
      const video = videoRef.current;
      if (video) {
        setCurrentTime(video.currentTime);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  const ensureModelReady = useCallback(async () => {
    const state = useMoveNetStore.getState();
    if (state.isReady && state.detector) {
      return true;
    }
    const targetVariant: ModelVariant =
      state.modelType ?? preferredModel ?? "lightning";
    await loadModel(targetVariant);
    const updated = useMoveNetStore.getState();
    return Boolean(updated.isReady && updated.detector);
  }, [preferredModel, loadModel]);

  const handleSeekTime = useCallback(
    (rawTime: number) => {
      const video = videoRef.current;
      if (!video) return;
      const maxTime =
        Number.isFinite(video.duration) && video.duration > 0
          ? video.duration
          : duration;
      const clamped = Math.max(0, Math.min(maxTime, rawTime));
      if (!video.paused) {
        video.pause();
      }
      video.currentTime = clamped;
      setCurrentTime(clamped);
    },
    [duration],
  );

  const handleTogglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      setActiveKeypointIndex(null);
      void video.play().catch(() => {});
    } else {
      video.pause();
    }
  }, [setActiveKeypointIndex]);

  const runDetectionForPose = useCallback(
    async (poseId: string, timestamp: number) => {
      const video = videoRef.current;
      if (!video) return;

      const controller = new AbortController();
      abortControllerRef.current?.abort();
      abortControllerRef.current = controller;

      setDetectionError(null);
      startDetectingPose(poseId);

      try {
        const keypoints = await detectPoseAtTimestamp({
          video,
          timestamp,
          detectFrame,
          ensureModelReady,
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        if (keypoints) {
          attachKeypoints(poseId, keypoints);
          setCurrentTime(video.currentTime);
        } else {
          const message =
            useMoveNetStore.getState().error ??
            "Could not detect a pose on this video frame.";
          setDetectionError(message);
          toast.error(message);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          const message =
            err instanceof Error ? err.message : "Pose detection failed.";
          setDetectionError(message);
          toast.error(message);
        }
      } finally {
        finishDetectingPose(poseId);
      }
    },
    [
      detectFrame,
      ensureModelReady,
      attachKeypoints,
      startDetectingPose,
      finishDetectingPose,
      setDetectionError,
    ],
  );

  const handleAddKeyPoseAtCurrentTime = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (!video.paused) {
      video.pause();
    }
    const timestamp = video.currentTime || 0;
    const poseId = addKeyPose(timestamp);
    const addedPose = useVideoTrackStore
      .getState()
      .keyPoses.find((p) => p.id === poseId);
    void runDetectionForPose(poseId, addedPose?.timestamp ?? timestamp);
  }, [addKeyPose, runDetectionForPose]);

  const handleRedetectSelected = useCallback(() => {
    if (!selectedPose) return;
    void runDetectionForPose(selectedPose.id, selectedPose.timestamp);
  }, [selectedPose, runDetectionForPose]);

  const handleDetectAll = useCallback(async () => {
    const video = videoRef.current;
    if (!video || keyPoses.length === 0) return;

    const targets = pendingPoses.length > 0 ? pendingPoses : keyPoses;
    const controller = new AbortController();
    abortControllerRef.current?.abort();
    abortControllerRef.current = controller;

    if (!video.paused) {
      video.pause();
    }

    setDetectionError(null);
    setDetectingAll(true);
    for (const target of targets) {
      startDetectingPose(target.id);
    }

    try {
      const summary = await detectPosesBatch({
        video,
        targets,
        detectFrame,
        ensureModelReady,
        signal: controller.signal,
        onPoseDetected: (id, keypoints) => {
          finishDetectingPose(id);
          if (keypoints) {
            attachKeypoints(id, keypoints);
          }
        },
      });

      if (!summary.aborted) {
        if (summary.failedCount > 0) {
          toast.warning(
            `Detected ${summary.detectedCount} of ${summary.total} Key Poses (${summary.failedCount} failed).`,
          );
        } else {
          toast.success(
            `Detected ${summary.detectedCount} Key ${summary.detectedCount === 1 ? "Pose" : "Poses"}.`,
          );
        }
      }
    } finally {
      for (const target of targets) {
        finishDetectingPose(target.id);
      }
      setDetectingAll(false);
    }
  }, [
    keyPoses,
    pendingPoses,
    detectFrame,
    ensureModelReady,
    attachKeypoints,
    startDetectingPose,
    finishDetectingPose,
    setDetectingAll,
    setDetectionError,
  ]);

  const handleSelectKeyPose = useCallback(
    (pose: EditorKeyPose) => {
      selectKeyPose(pose.id);
      const video = videoRef.current;
      if (video) {
        void seekVideoToTimestamp(video, pose.timestamp)
          .then(() => {
            setCurrentTime(video.currentTime);
          })
          .catch(() => {});
      }
    },
    [selectKeyPose],
  );

  const handleDeleteSelected = useCallback(() => {
    if (!selectedPose) return;
    removeKeyPose(selectedPose.id);
  }, [selectedPose, removeKeyPose]);

  const handleUndo = useCallback(() => {
    useVideoTrackStore.temporal.getState().undo();
  }, []);

  const handleRedo = useCallback(() => {
    useVideoTrackStore.temporal.getState().redo();
  }, []);

  // Keyboard shortcuts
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
        setActiveKeypointIndex(null);
        return;
      }

      if (e.code === "Space") {
        if (target?.tagName === "BUTTON") return;
        e.preventDefault();
        handleTogglePlay();
        return;
      }

      if (e.key === "ArrowLeft" && !isPlaying && !isDetectingAll) {
        e.preventDefault();
        handleSeekTime(Math.max(0, currentTime - 0.1));
        return;
      }

      if (e.key === "ArrowRight" && !isPlaying && !isDetectingAll) {
        e.preventDefault();
        handleSeekTime(Math.min(duration, currentTime + 0.1));
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    isPlaying,
    isDetectingAll,
    currentTime,
    duration,
    handleUndo,
    handleRedo,
    handleTogglePlay,
    handleSeekTime,
    setActiveKeypointIndex,
  ]);

  if (!videoUrl) return null;

  const isDetectingSelected =
    selectedPose !== null && detectingPoseIds.includes(selectedPose.id);

  return (
    <section className="flex flex-col gap-4" aria-label="Video Key Pose Editor">
      <VideoEditorHeader
        videoWidth={videoWidth}
        videoHeight={videoHeight}
        duration={duration}
        keyPosesCount={keyPoses.length}
        pendingCount={pendingPoses.length}
        canUndo={pastCount > 0}
        canRedo={futureCount > 0}
        isDetectingAll={isDetectingAll}
        isModelLoading={isModelLoading}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onDetectAll={() => void handleDetectAll()}
        onBackToUpload={onBackToUpload}
        onContinueToPreview={onContinueToPreview}
      />

      <Card>
        <VideoTimelineBar
          videoRef={videoRef}
          videoUrl={videoUrl}
          duration={duration}
          currentTime={currentTime}
          isPlaying={isPlaying}
          keyPoses={keyPoses}
          selectedPose={selectedPose}
          isDetectingSelected={isDetectingSelected}
          isDetectingAll={isDetectingAll}
          onTogglePlay={handleTogglePlay}
          onSeekTime={handleSeekTime}
          onAddKeyPoseAtCurrentTime={handleAddKeyPoseAtCurrentTime}
          onRedetectSelected={handleRedetectSelected}
          onSelectKeyPose={handleSelectKeyPose}
        />

        <CardContent className="space-y-4 pt-4">
          <div className="flex flex-col items-center gap-4 lg:flex-row lg:items-start">
            <VideoPoseCanvas
              videoRef={videoRef}
              videoUrl={videoUrl}
              videoWidth={videoWidth}
              videoHeight={videoHeight}
              currentTime={currentTime}
              isPlaying={isPlaying}
              selectedPose={selectedPose}
              prevPose={prevPose}
              isDetectingSelected={isDetectingSelected}
            />

            <VideoSkeletonInspector
              selectedPose={selectedPose}
              isDetectingSelected={isDetectingSelected}
              isDetectingAll={isDetectingAll}
              onRedetectSelected={handleRedetectSelected}
              onDeleteSelected={handleDeleteSelected}
            />
          </div>
        </CardContent>

        <VideoKeyposesFooter
          keyPoses={keyPoses}
          selectedPoseId={selectedPose?.id ?? null}
          detectingPoseIds={detectingPoseIds}
          videoWidth={videoWidth}
          videoHeight={videoHeight}
          onSelectKeyPose={handleSelectKeyPose}
          onRemoveKeyPose={removeKeyPose}
        />
      </Card>
    </section>
  );
}
