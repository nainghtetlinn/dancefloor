"use client";

import { ChevronLeft, Pause, Play, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import {
  getChoreographyEndTime,
  resolvePlaybackTick,
} from "@/lib/choreography";
import { formatDuration } from "@/lib/utils";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { useAudioStore } from "../../_lib/useAudioStore";
import { useRecordingStore } from "../../_lib/useRecordingStore";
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
  const storeMirrorCamera = useSettingsStore((s) => s.mirrorCamera);
  const mirrorCamera = take?.recordedMirror ?? storeMirrorCamera;

  const [displayTime, setDisplayTime] = useState(0);
  const reachedEndRef = useRef(false);

  const frames = take?.frames ?? [];
  const keyPoses = take?.keyPoses ?? [];
  const endTime = getChoreographyEndTime(frames) ?? duration;

  const applyPreviewTime = useCallback(
    (
      rawTime: number,
      options?: {
        syncWaveSurfer?: boolean;
        preserveEndStateOnSubMsDrift?: boolean;
      },
    ) => {
      const { syncWaveSurfer = false, preserveEndStateOnSubMsDrift = false } =
        options ?? {};

      // WaveSurfer can emit a post-pause `timeupdate` slightly (< 1e-3s) before
      // `endTime`; preserve `reachedEndRef` so Play still restarts from 0.
      if (
        preserveEndStateOnSubMsDrift &&
        reachedEndRef.current &&
        rawTime <= endTime &&
        endTime - rawTime < 1e-3
      ) {
        setDisplayTime(endTime);
        return;
      }

      const { finished, time } = resolvePlaybackTick(rawTime, endTime);
      reachedEndRef.current = finished;
      if (syncWaveSurfer && ws) {
        ws.setTime(time);
      }
      setDisplayTime(time);
    },
    [ws, endTime],
  );

  // Keep scrubber timestamp synced and clamped with WaveSurfer during idle/interaction
  useEffect(() => {
    if (!ws) return;

    applyPreviewTime(ws.getCurrentTime(), {
      preserveEndStateOnSubMsDrift: true,
    });

    const unsubscribeInteraction = ws.on("interaction", (time) => {
      applyPreviewTime(time);
    });
    const unsubscribeTimeUpdate = ws.on("timeupdate", (time) => {
      if (!isPlaying) {
        applyPreviewTime(time, { preserveEndStateOnSubMsDrift: true });
      }
    });

    return () => {
      unsubscribeInteraction();
      unsubscribeTimeUpdate();
    };
  }, [ws, isPlaying, applyPreviewTime]);

  // Smooth scrubber updates and end-of-choreography pause during playback
  useEffect(() => {
    if (!isPlaying || !ws || frames.length === 0) return;

    let rafId = 0;
    let lastUiSync = 0;

    const tick = (now: number) => {
      const { finished, time } = resolvePlaybackTick(
        ws.getCurrentTime(),
        endTime,
      );
      if (finished) {
        reachedEndRef.current = true;
        if (ws.isPlaying()) {
          ws.pause();
        }
        ws.setTime(time);
        setDisplayTime(time);
        return;
      }
      if (now - lastUiSync > 50) {
        setDisplayTime(time);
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
    if (
      reachedEndRef.current ||
      resolvePlaybackTick(ws.getCurrentTime(), endTime).finished
    ) {
      reachedEndRef.current = false;
      ws.setTime(0);
      setDisplayTime(0);
    }
    void ws.play();
  };

  const handleRestart = () => {
    if (!ws) return;
    reachedEndRef.current = false;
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
                const rawTime = Array.isArray(val) ? val[0] : val;
                if (typeof rawTime === "number" && !Number.isNaN(rawTime)) {
                  applyPreviewTime(rawTime, { syncWaveSurfer: true });
                }
              }}
              disabled={!ws || frames.length === 0}
              className="flex-1"
              aria-label="Preview timeline scrubber"
            />

            {/* Time counter */}
            <span className="shrink-0 font-mono text-muted-foreground text-xs tabular-nums">
              {formatDuration(displayTime)} / {formatDuration(endTime)}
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
