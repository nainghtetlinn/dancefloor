"use client";

import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Plus,
  Redo2,
  Undo2,
} from "lucide-react";
import { type RefObject, useEffect, useRef, useState } from "react";
import WaveSurfer from "wavesurfer.js";
import Hover from "wavesurfer.js/dist/plugins/hover.js";
import RegionsPlugin from "wavesurfer.js/dist/plugins/regions.js";
import TimelinePlugin from "wavesurfer.js/dist/plugins/timeline.js";
import { Button } from "@/components/ui/button";
import { CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDuration } from "@/lib/utils";
import type { EditorKeyPose } from "../../_lib/useVideoTrackStore";

interface VideoTimelineBarProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  videoUrl: string;
  duration: number;
  currentTime: number;
  isPlaying: boolean;
  keyPoses: readonly EditorKeyPose[];
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onTogglePlay: () => void;
  onSeekTime: (time: number) => void;
  onAddKeyPoseAtCurrentTime: () => void;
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
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onTogglePlay,
  onSeekTime,
  onAddKeyPoseAtCurrentTime,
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
  const [isWaveformReady, setIsWaveformReady] = useState(false);
  const [waveformDuration, setWaveformDuration] = useState(0);
  const [waveformFailed, setWaveformFailed] = useState(false);

  // Sync WaveSurfer directly to the <video> element via `media`
  useEffect(() => {
    const container = waveformContainerRef.current;
    const videoEl = videoRef.current;
    if (!container || !videoEl || !videoUrl) return;

    setIsWaveformLoading(true);
    setIsWaveformReady(false);
    setWaveformDuration(0);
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
      cursorWidth: 2,
      waveColor: "oklch(0.711 0.019 323.02)",
      progressColor: "oklch(0.518 0.253 323.949)",
      cursorColor: "oklch(0.518 0.253 323.949)",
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

    const syncWaveformDuration = () => {
      const nextDuration = ws.getDuration();
      if (nextDuration > 0) {
        setWaveformDuration(nextDuration);
      }
    };

    const unsubRegionClick = regions.on("region-clicked", (region, e) => {
      e.stopPropagation();
      const matched = keyPosesRef.current.find(
        (pose) => `key-pose-${pose.id}` === region.id,
      );
      if (matched) {
        onSelectKeyPoseRef.current(matched);
      }
    });

    const handleLoadedMetadata = () => {
      syncWaveformDuration();
    };
    videoEl.addEventListener("loadedmetadata", handleLoadedMetadata);

    ws.on("ready", () => {
      setIsWaveformLoading(false);
      setIsWaveformReady(true);
      syncWaveformDuration();
    });
    ws.on("decode", () => {
      setIsWaveformLoading(false);
      setIsWaveformReady(true);
      syncWaveformDuration();
    });
    ws.on("error", () => {
      setIsWaveformLoading(false);
      setWaveformFailed(true);
    });

    return () => {
      videoEl.removeEventListener("loadedmetadata", handleLoadedMetadata);
      unsubRegionClick();
      regionsRef.current = null;
      ws.destroy();
    };
  }, [videoRef, videoUrl]);

  // Keep Key Pose markers synced once WaveSurfer is ready with a valid duration
  useEffect(() => {
    const regions = regionsRef.current;
    if (!regions || !isWaveformReady || waveformDuration <= 0) return;

    regions.clearRegions();
    for (const pose of keyPoses) {
      const region = regions.addRegion({
        id: `key-pose-${pose.id}`,
        start: pose.timestamp,
        drag: false,
        resize: false,
        color: "oklch(0.858 0.135 199)",
      });
      if (region.element) {
        region.element.style.cursor = "pointer";
        region.element.title = `Jump to Key Pose (${pose.timestamp.toFixed(2)}s)`;

        const hitArea = document.createElement("span");
        hitArea.setAttribute("aria-hidden", "true");
        hitArea.style.position = "absolute";
        hitArea.style.top = "0";
        hitArea.style.bottom = "0";
        hitArea.style.left = "-6px";
        hitArea.style.width = "12px";
        hitArea.style.cursor = "pointer";
        region.element.appendChild(hitArea);
      }
    }

    return () => {
      regions.clearRegions();
    };
  }, [keyPoses, isWaveformReady, waveformDuration]);

  return (
    <CardHeader className="space-y-3 border-border/60 border-b pb-4">
      {/* Synced WaveSurfer Waveform + Key Pose Markers */}
      {!waveformFailed && (
        <div className="relative min-h-[82px] w-full">
          <div ref={waveformContainerRef} className="w-full" />
          {isWaveformLoading && (
            <Skeleton className="absolute inset-0 z-10 h-full w-full rounded" />
          )}
        </div>
      )}

      {/* Playback & Key Pose Actions */}
      <div className="flex flex-wrap items-center gap-2.5">
        <Button
          type="button"
          size="icon"
          onClick={onTogglePlay}
          disabled={duration <= 0}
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
          disabled={isPlaying || currentTime <= 0}
          onClick={() =>
            onSeekTime(Math.max(0, currentTime - TIMELINE_STEP_SEC))
          }
          aria-label="Step back 0.1s"
          title="Step back 0.1s (ArrowLeft)"
        >
          <ChevronLeft className="size-4" />
        </Button>

        <Button
          type="button"
          size="icon"
          variant="outline"
          disabled={isPlaying || currentTime >= duration}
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
            size="icon-sm"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            aria-label="Undo Key Pose edit"
          >
            <Undo2 className="size-3.5" />
          </Button>

          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo (Ctrl+Shift+Z)"
            aria-label="Redo Key Pose edit"
          >
            <Redo2 className="size-3.5" />
          </Button>

          <Button
            type="button"
            size="sm"
            disabled={duration <= 0}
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
