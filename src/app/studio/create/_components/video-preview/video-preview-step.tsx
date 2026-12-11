"use client";

import { ChevronLeft, Pause, Play, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import { prepareChoreographyExportV2 } from "@/lib/choreography";
import { formatDuration } from "@/lib/utils";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { useVideoTrackStore } from "../../_lib/useVideoTrackStore";
import { extractPublishableKeyPoses } from "../../_lib/video-publish";
import { VideoChromaPreview } from "./video-chroma-preview";
import { VideoPublishPanel } from "./video-publish-panel";

interface VideoPreviewStepProps {
  onBackToEditor: () => void;
  onUploadingChange?: (isUploading: boolean) => void;
}

export function VideoPreviewStep({
  onBackToEditor,
  onUploadingChange,
}: VideoPreviewStepProps) {
  const videoFile = useVideoTrackStore((s) => s.videoFile);
  const videoUrl = useVideoTrackStore((s) => s.videoUrl);
  const duration = useVideoTrackStore((s) => s.duration);
  const videoWidth = useVideoTrackStore((s) => s.videoWidth);
  const videoHeight = useVideoTrackStore((s) => s.videoHeight);
  const keyPoses = useVideoTrackStore((s) => s.keyPoses);
  const threshold = useSettingsStore((s) => s.threshold);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [cueSeekVersion, setCueSeekVersion] = useState(0);
  const [isUploading, setIsUploading] = useState(false);

  const previewKeyPoses = useMemo(
    () =>
      prepareChoreographyExportV2(extractPublishableKeyPoses(keyPoses), {
        threshold,
      }).keyPoses,
    [keyPoses, threshold],
  );

  // Sync playback state with <video> element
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
    const onTimeUpdate = () => {
      setCurrentTime(video.currentTime || 0);
    };

    video.addEventListener("play", onPlay);
    video.addEventListener("pause", onPause);
    video.addEventListener("ended", onEnded);
    video.addEventListener("timeupdate", onTimeUpdate);

    return () => {
      video.removeEventListener("play", onPlay);
      video.removeEventListener("pause", onPause);
      video.removeEventListener("ended", onEnded);
      video.removeEventListener("timeupdate", onTimeUpdate);
    };
  }, [videoUrl]);

  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    const tick = () => {
      if (videoRef.current) {
        setCurrentTime(videoRef.current.currentTime);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  const pausePlayback = useCallback(() => {
    const video = videoRef.current;
    if (video && !video.paused) {
      video.pause();
    }
  }, []);

  const handleTogglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      if (duration > 0 && video.currentTime >= duration - 0.01) {
        video.currentTime = 0;
        setCurrentTime(0);
        setCueSeekVersion((prev) => prev + 1);
      }
      void video.play().catch(() => {});
    } else {
      video.pause();
    }
  }, [duration]);

  const handleRestart = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = 0;
    setCurrentTime(0);
    setCueSeekVersion((prev) => prev + 1);
  }, []);

  const handleSeek = useCallback(
    (rawTime: number) => {
      const video = videoRef.current;
      if (!video) return;
      const maxTime =
        Number.isFinite(video.duration) && video.duration > 0
          ? video.duration
          : duration;
      const clamped = Math.max(0, Math.min(maxTime, rawTime));
      video.currentTime = clamped;
      setCurrentTime(clamped);
      setCueSeekVersion((prev) => prev + 1);
    },
    [duration],
  );

  // Spacebar play/pause outside form fields
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "BUTTON" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.code === "Space") {
        e.preventDefault();
        handleTogglePlay();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleTogglePlay]);

  if (!videoUrl) return null;

  const sliderMax = Math.max(duration, 0.01);
  const atmosphereMode = isPlaying
    ? "playing"
    : currentTime > 0 && (duration <= 0 || currentTime < duration - 0.01)
      ? "paused"
      : "idle";

  return (
    <section
      className="flex flex-col gap-4"
      aria-label="Chroma-Key Preview & Publish"
    >
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="icon"
            disabled={isUploading}
            onClick={() => {
              pausePlayback();
              onBackToEditor();
            }}
            title="Back to Key Pose editor"
            aria-label="Back to Key Pose editor"
          >
            <ChevronLeft className="size-4" />
          </Button>

          <Badge variant="secondary" className="font-mono text-xs tabular-nums">
            {videoWidth}×{videoHeight}
          </Badge>
          <Badge variant="outline" className="font-mono text-xs tabular-nums">
            {formatDuration(duration)}
          </Badge>
          <Badge variant="default" className="font-mono text-xs tabular-nums">
            {previewKeyPoses.length} key{" "}
            {previewKeyPoses.length === 1 ? "pose" : "poses"}
          </Badge>
        </div>
      </div>

      {/* Main Preview + Publish Form Card */}
      <Card>
        <CardHeader className="border-border/60 border-b pb-4">
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              size="icon"
              disabled={duration <= 0}
              onClick={handleTogglePlay}
              aria-label={isPlaying ? "Pause preview" : "Play preview"}
            >
              {isPlaying ? (
                <Pause className="size-4" />
              ) : (
                <Play className="size-4" />
              )}
            </Button>

            <Button
              type="button"
              size="icon"
              variant="outline"
              disabled={duration <= 0}
              onClick={handleRestart}
              aria-label="Restart preview"
            >
              <RotateCcw className="size-4" />
            </Button>

            <Slider
              min={0}
              max={sliderMax}
              step={0.01}
              value={[Math.min(currentTime, sliderMax)]}
              onValueChange={(val) => {
                const rawTime = Array.isArray(val) ? val[0] : val;
                if (typeof rawTime === "number" && !Number.isNaN(rawTime)) {
                  handleSeek(rawTime);
                }
              }}
              disabled={duration <= 0}
              className="flex-1"
              aria-label="Preview playback scrubber"
            />

            <span className="shrink-0 font-mono text-muted-foreground text-xs tabular-nums">
              {formatDuration(currentTime)} / {formatDuration(duration)}
            </span>
          </div>
        </CardHeader>

        <CardContent className="pt-4">
          <div className="flex flex-col items-stretch gap-4 lg:flex-row lg:items-start">
            <VideoChromaPreview
              videoRef={videoRef}
              videoUrl={videoUrl}
              videoWidth={videoWidth}
              videoHeight={videoHeight}
              keyPoses={previewKeyPoses}
              isPlaying={isPlaying}
              atmosphereMode={atmosphereMode}
              cueSeekVersion={cueSeekVersion}
            />

            <VideoPublishPanel
              videoFile={videoFile}
              keyPoses={keyPoses}
              duration={duration}
              onBeforeUpload={pausePlayback}
              onUploadingChange={(uploading) => {
                setIsUploading(uploading);
                onUploadingChange?.(uploading);
              }}
            />
          </div>
        </CardContent>
      </Card>
    </section>
  );
}
