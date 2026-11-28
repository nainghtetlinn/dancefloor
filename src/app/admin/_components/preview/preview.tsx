"use client";

import { ChevronLeft, Pause, Play, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import { formatTime } from "@/lib/utils";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { useAudioStore } from "../../lib/useAudioStore";
import { useRecordingStore } from "../../lib/useRecordingStore";
import { PreviewCanvas } from "./preview-canvas";
import { PublishPanel } from "./publish-panel";

export const Preview = () => {
  const take = useRecordingStore((s) => s.take);
  const setStage = useRecordingStore((s) => s.setStage);

  const ws = useAudioStore((s) => s.ws);
  const isPlaying = useAudioStore((s) => s.isPlaying);
  const duration = useAudioStore((s) => s.duration);
  const pause = useAudioStore((s) => s.pause);

  const threshold = useSettingsStore((s) => s.threshold);
  const mirrorCamera = useSettingsStore((s) => s.mirrorCamera);

  const [displayTime, setDisplayTime] = useState(0);

  const frames = take?.frames ?? [];
  const keyPoses = take?.keyPoses ?? [];
  const endTime =
    frames.length > 0 ? frames[frames.length - 1].audioTimestamp : duration;

  // Keep scrubber timestamp synced with WaveSurfer during idle/interaction
  useEffect(() => {
    if (!ws) return;
    setDisplayTime(ws.getCurrentTime());

    const unsubscribeInteraction = ws.on("interaction", (time) => {
      setDisplayTime(time);
    });
    const unsubscribeTimeUpdate = ws.on("timeupdate", (time) => {
      if (!isPlaying) {
        setDisplayTime(time);
      }
    });

    return () => {
      unsubscribeInteraction();
      unsubscribeTimeUpdate();
    };
  }, [ws, isPlaying]);

  // Smooth scrubber updates during playback
  useEffect(() => {
    if (!isPlaying || !ws || frames.length === 0) return;

    let rafId = 0;
    let lastUiSync = 0;

    const tick = (now: number) => {
      const currentTime = ws.getCurrentTime();
      if (currentTime >= endTime) {
        ws.pause();
        ws.setTime(endTime);
        setDisplayTime(endTime);
        return;
      }
      if (now - lastUiSync > 50) {
        setDisplayTime(currentTime);
        lastUiSync = now;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, ws, frames.length, endTime]);

  if (!take) return null;

  const durationSec =
    frames.length > 0
      ? (
          frames[frames.length - 1].audioTimestamp - frames[0].audioTimestamp
        ).toFixed(1)
      : "0.0";

  const handleBackToEdit = () => {
    if (isPlaying) pause();
    setStage("editor");
  };

  const handleTogglePlay = () => {
    if (!ws || frames.length === 0) return;
    if (isPlaying) {
      ws.pause();
      return;
    }
    if (ws.getCurrentTime() >= endTime) {
      ws.setTime(0);
    }
    ws.play();
  };

  const handleRestart = () => {
    if (!ws) return;
    ws.setTime(0);
    setDisplayTime(0);
  };

  const sliderMax = Math.max(endTime, 0.01);

  return (
    <section
      className="flex flex-col gap-4"
      aria-label="Choreography Preview & Upload"
    >
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="icon"
            onClick={handleBackToEdit}
            title="Back to keyframe editor"
            aria-label="Back to keyframe editor"
          >
            <ChevronLeft className="size-4" />
          </Button>

          <Badge variant="secondary" className="font-mono text-xs tabular-nums">
            {frames.length} {frames.length === 1 ? "frame" : "frames"}
          </Badge>
          <Badge variant="outline" className="font-mono text-xs tabular-nums">
            {durationSec}s
          </Badge>
          <Badge variant="default" className="font-mono text-xs tabular-nums">
            {keyPoses.length} key {keyPoses.length === 1 ? "pose" : "poses"}
          </Badge>
        </div>
      </div>

      {/* Main Card */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center gap-3">
            {/* Play/Pause */}
            <Button
              size="icon"
              disabled={frames.length === 0 || !ws}
              onClick={handleTogglePlay}
              aria-label={isPlaying ? "Pause preview" : "Play preview"}
            >
              {isPlaying ? (
                <Pause className="size-4" />
              ) : (
                <Play className="size-4" />
              )}
            </Button>

            {/* Restart */}
            <Button
              size="icon"
              variant="outline"
              disabled={frames.length === 0 || !ws}
              onClick={handleRestart}
              aria-label="Restart preview"
            >
              <RotateCcw className="size-4" />
            </Button>

            {/* Timeline scrubber */}
            <Slider
              min={0}
              max={sliderMax}
              step={0.01}
              value={[Math.min(displayTime, sliderMax)]}
              onValueChange={(val) => {
                if (!ws) return;
                const nextTime = Array.isArray(val) ? val[0] : val;
                if (typeof nextTime === "number" && !Number.isNaN(nextTime)) {
                  ws.setTime(nextTime);
                  setDisplayTime(nextTime);
                }
              }}
              disabled={!ws || frames.length === 0}
              className="flex-1"
              aria-label="Preview timeline scrubber"
            />

            {/* Time counter */}
            <span className="shrink-0 font-mono text-muted-foreground text-xs tabular-nums">
              {formatTime(displayTime)} / {formatTime(endTime)}
            </span>
          </div>
        </CardHeader>

        {/* Workspace (Preview Canvas + Publish Panel) */}
        <CardContent className="space-y-4">
          <div className="flex flex-col items-center gap-4 lg:flex-row lg:items-start">
            <PreviewCanvas
              frames={frames}
              keyPoses={keyPoses}
              ws={ws}
              isPlaying={isPlaying}
              endTime={endTime}
              threshold={threshold}
              mirrorCamera={mirrorCamera}
            />

            <PublishPanel
              frames={frames}
              keyPoses={keyPoses}
              duration={duration}
            />
          </div>
        </CardContent>
      </Card>
    </section>
  );
};
