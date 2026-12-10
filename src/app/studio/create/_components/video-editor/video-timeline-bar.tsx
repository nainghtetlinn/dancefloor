"use client";

import {
  ChevronLeft,
  ChevronRight,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
} from "lucide-react";
import { type RefObject, useEffect, useRef, useState } from "react";
import WaveSurfer from "wavesurfer.js";
import Hover from "wavesurfer.js/dist/plugins/hover.js";
import RegionsPlugin from "wavesurfer.js/dist/plugins/regions.js";
import TimelinePlugin from "wavesurfer.js/dist/plugins/timeline.js";
import { Button } from "@/components/ui/button";
import { CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Slider } from "@/components/ui/slider";
import { formatDuration } from "@/lib/utils";
import type { EditorKeyPose } from "../../_lib/useVideoTrackStore";

interface VideoTimelineBarProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  videoUrl: string;
  duration: number;
  currentTime: number;
  isPlaying: boolean;
  keyPoses: readonly EditorKeyPose[];
  selectedPose: EditorKeyPose | null;
  isDetectingSelected: boolean;
  isDetectingAll: boolean;
  onTogglePlay: () => void;
  onSeekTime: (time: number) => void;
  onAddKeyPoseAtCurrentTime: () => void;
  onRedetectSelected: () => void;
  onSelectKeyPose: (pose: EditorKeyPose) => void;
}

const TIMELINE_STEP_SEC = 0.1;

export function VideoTimelineBar({
  videoRef,
  videoUrl,
  duration,
  currentTime,
  isPlaying,
  keyPoses,
  selectedPose,
  isDetectingSelected,
  isDetectingAll,
  onTogglePlay,
  onSeekTime,
  onAddKeyPoseAtCurrentTime,
  onRedetectSelected,
  onSelectKeyPose,
}: VideoTimelineBarProps) {
  const waveformContainerRef = useRef<HTMLDivElement | null>(null);
  const regionsRef = useRef<ReturnType<typeof RegionsPlugin.create> | null>(
    null,
  );
  const keyPosesRef = useRef(keyPoses);
  keyPosesRef.current = keyPoses;
  const onSelectKeyPoseRef = useRef(onSelectKeyPose);
  onSelectKeyPoseRef.current = onSelectKeyPose;

  const [isWaveformLoading, setIsWaveformLoading] = useState(true);
  const [waveformFailed, setWaveformFailed] = useState(false);

  // Sync WaveSurfer directly to the <video> element via `media`
  useEffect(() => {
    const container = waveformContainerRef.current;
    const videoEl = videoRef.current;
    if (!container || !videoEl || !videoUrl) return;

    setIsWaveformLoading(true);
    setWaveformFailed(false);

    const regions = RegionsPlugin.create();
    regionsRef.current = regions;

    const ws = WaveSurfer.create({
      container,
      media: videoEl,
      height: 64,
      barWidth: 2,
      barHeight: 0.8,
      barRadius: 12,
      cursorWidth: 1,
      waveColor: "oklch(0.711 0.019 323.02)",
      progressColor: "oklch(0.452 0.211 324.591)",
      cursorColor: "oklch(0.858 0.135 199)",
      normalize: true,
      dragToSeek: true,
      hideScrollbar: true,
      autoScroll: true,
      autoCenter: true,
      plugins: [
        TimelinePlugin.create(),
        Hover.create({
          lineColor: "oklch(0.858 0.135 199)",
          lineWidth: 2,
          labelBackground: "#555",
          labelColor: "#fff",
          labelSize: "11px",
        }),
        regions,
      ],
    });

    const unsubRegionClick = regions.on("region-clicked", (region, e) => {
      e.stopPropagation();
      const matched = keyPosesRef.current.find(
        (pose) => `key-pose-${pose.id}` === region.id,
      );
      if (matched) {
        onSelectKeyPoseRef.current(matched);
      }
    });

    ws.on("ready", () => {
      setIsWaveformLoading(false);
    });
    ws.on("decode", () => {
      setIsWaveformLoading(false);
    });
    ws.on("error", () => {
      setIsWaveformLoading(false);
      setWaveformFailed(true);
    });

    return () => {
      unsubRegionClick();
      regionsRef.current = null;
      ws.destroy();
    };
  }, [videoRef, videoUrl]);

  // Keep Key Pose markers synced on the WaveSurfer timeline
  useEffect(() => {
    const regions = regionsRef.current;
    if (!regions) return;

    regions.clearRegions();
    for (const pose of keyPoses) {
      const isSelected = selectedPose?.id === pose.id;
      regions.addRegion({
        id: `key-pose-${pose.id}`,
        start: pose.timestamp,
        drag: false,
        resize: false,
        color: isSelected ? "rgb(34, 211, 238)" : "rgb(217, 70, 239)",
      });
    }

    return () => {
      regions.clearRegions();
    };
  }, [keyPoses, selectedPose?.id]);

  const sliderMax = Math.max(duration, 0.01);

  return (
    <CardHeader className="space-y-3 border-border/60 border-b pb-4">
      {/* Synced WaveSurfer Waveform + Key Pose Markers */}
      {!waveformFailed && (
        <div className="relative min-h-[82px] w-full overflow-hidden rounded-md border border-border/50 bg-background/60 px-2 py-1">
          <div ref={waveformContainerRef} className="w-full" />
          {isWaveformLoading && (
            <Skeleton className="absolute inset-0 z-10 h-full w-full rounded" />
          )}
        </div>
      )}

      {/* Playback, Scrubber & On-Demand Key Pose Actions */}
      <div className="flex flex-wrap items-center gap-2.5">
        <Button
          type="button"
          size="icon"
          onClick={onTogglePlay}
          disabled={duration <= 0 || isDetectingAll}
          aria-label={isPlaying ? "Pause video" : "Play video"}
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
          disabled={isPlaying || currentTime <= 0 || isDetectingAll}
          onClick={() =>
            onSeekTime(Math.max(0, currentTime - TIMELINE_STEP_SEC))
          }
          aria-label="Step back 0.1s"
          title="Step back 0.1s (ArrowLeft)"
        >
          <ChevronLeft className="size-4" />
        </Button>

        <Slider
          min={0}
          max={sliderMax}
          step={0.01}
          value={[Math.min(currentTime, sliderMax)]}
          onValueChange={(val) => {
            if (isDetectingAll) return;
            const nextTime = Array.isArray(val) ? val[0] : val;
            if (typeof nextTime === "number" && !Number.isNaN(nextTime)) {
              onSeekTime(nextTime);
            }
          }}
          disabled={duration <= 0 || isDetectingAll}
          className="min-w-36 flex-1"
          aria-label="Video timeline scrubber"
        />

        <Button
          type="button"
          size="icon"
          variant="outline"
          disabled={isPlaying || currentTime >= duration || isDetectingAll}
          onClick={() =>
            onSeekTime(Math.min(duration, currentTime + TIMELINE_STEP_SEC))
          }
          aria-label="Step forward 0.1s"
          title="Step forward 0.1s (ArrowRight)"
        >
          <ChevronRight className="size-4" />
        </Button>

        <span className="shrink-0 font-mono text-muted-foreground text-xs tabular-nums">
          {formatDuration(currentTime)} / {formatDuration(duration)}
        </span>

        <div className="ml-auto flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!selectedPose || isDetectingSelected || isDetectingAll}
            onClick={onRedetectSelected}
          >
            {isDetectingSelected ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <RefreshCw className="size-4" />
            )}
            Re-detect
          </Button>

          <Button
            type="button"
            size="sm"
            disabled={duration <= 0 || isDetectingAll}
            onClick={onAddKeyPoseAtCurrentTime}
          >
            <Plus className="size-4" />
            Add Key Pose
          </Button>
        </div>
      </div>
    </CardHeader>
  );
}
