"use client";

import { useCallback, useEffect, useRef } from "react";
import type WaveSurfer from "wavesurfer.js";
import { drawPose } from "@/hooks/use-draw";
import {
  getActiveKeyPoseCues,
  interpolateFrameAtTime,
  KEY_POSE_EXIT_SEC,
  KEY_POSE_LEAD_IN_SEC,
  resolvePlaybackTick,
} from "@/lib/choreography";
import type { KeyPose, RecordedFrame } from "../../_lib/useRecordingStore";

const CANVAS_W = 640;
const CANVAS_H = 480;

// Just Dance bottom-right skeleton cue geometry (right-to-left ending at 70% canvas width)
const CUE_POSE_W = 104;
const CUE_POSE_H = 78;
const CUE_BASE_Y = CANVAS_H - CUE_POSE_H - 12;
const CUE_END_CENTER_X = CANVAS_W * 0.7;
const CUE_START_CENTER_X = CANVAS_W + CUE_POSE_W * 0.5;

interface PreviewCanvasProps {
  frames: readonly RecordedFrame[];
  keyPoses: readonly KeyPose[];
  ws: WaveSurfer | null;
  isPlaying: boolean;
  endTime: number;
  threshold: number;
  mirrorCamera: boolean;
}

export const PreviewCanvas = ({
  frames,
  keyPoses,
  ws,
  isPlaying,
  endTime,
  threshold,
  mirrorCamera,
}: PreviewCanvasProps) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);

  // Configure HiDPI canvas once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(CANVAS_W * dpr);
    canvas.height = Math.round(CANVAS_H * dpr);

    const ctx = canvas.getContext("2d", { desynchronized: true });
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctxRef.current = ctx;
  }, []);

  const renderAtTime = useCallback(
    (time: number) => {
      const ctx = ctxRef.current;
      if (!ctx) return;

      // 1. Background stage
      ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
      const bgGrad = ctx.createRadialGradient(
        CANVAS_W * 0.5,
        CANVAS_H * 0.42,
        40,
        CANVAS_W * 0.5,
        CANVAS_H * 0.5,
        CANVAS_W * 0.72,
      );
      bgGrad.addColorStop(0, "#171126");
      bgGrad.addColorStop(1, "#09090d");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      // 2. Smooth virtual interpolated dancer pose
      const virtualKeypoints = interpolateFrameAtTime(frames, time, threshold);
      if (virtualKeypoints) {
        drawPose(ctx, virtualKeypoints, CANVAS_W, CANVAS_H, {
          threshold: 0.5,
          mirror: mirrorCamera,
          point: { size: 10, color: "#ffffff", fillColor: "#d946ef" },
          segment: { width: 3, color: "#f8fafc" },
        });
      }

      // 3. Just Dance bottom-right skeleton cues
      if (keyPoses.length > 0) {
        drawKeyPoseCues(ctx, keyPoses, time, threshold, mirrorCamera);
      }
    },
    [frames, keyPoses, threshold, mirrorCamera],
  );

  // Sync initial / paused / interaction renders
  useEffect(() => {
    const current = ws ? ws.getCurrentTime() : 0;
    renderAtTime(resolvePlaybackTick(current, endTime).time);

    if (!ws) return;
    const unsubscribeInteraction = ws.on("interaction", (time) => {
      renderAtTime(resolvePlaybackTick(time, endTime).time);
    });
    const unsubscribeTimeUpdate = ws.on("timeupdate", (time) => {
      if (!isPlaying) {
        renderAtTime(resolvePlaybackTick(time, endTime).time);
      }
    });

    return () => {
      unsubscribeInteraction();
      unsubscribeTimeUpdate();
    };
  }, [ws, isPlaying, endTime, renderAtTime]);

  // Smooth 60fps+ virtual frame loop during playback
  useEffect(() => {
    if (!isPlaying || !ws || frames.length === 0) return;

    let rafId = 0;

    const tick = () => {
      const { finished, time } = resolvePlaybackTick(
        ws.getCurrentTime(),
        endTime,
      );

      renderAtTime(time);

      if (finished) {
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, ws, frames.length, endTime, renderAtTime]);

  return (
    <div className="relative w-full max-w-[640px] select-none lg:w-[640px] lg:shrink-0">
      <canvas
        ref={canvasRef}
        className="aspect-[4/3] w-full rounded-lg border border-border/70 bg-black shadow-inner"
      />
    </div>
  );
};

function drawKeyPoseCues(
  ctx: CanvasRenderingContext2D,
  keyPoses: readonly KeyPose[],
  currentTime: number,
  threshold: number,
  mirrorCamera: boolean,
): void {
  // Active approaching and exiting key poses (drawn farthest-first so closest sits on top)
  const cues = getActiveKeyPoseCues(
    keyPoses,
    currentTime,
    KEY_POSE_LEAD_IN_SEC,
    KEY_POSE_EXIT_SEC,
  );
  for (let i = cues.length - 1; i >= 0; i--) {
    const cue = cues[i];
    const isExiting = cue.exitProgress > 0;
    const enterT = Math.min(1, cue.progress / 0.22);
    const easeEnter = 1 - (1 - enterT) ** 3;
    const easeExit = 1 - (1 - cue.exitProgress) ** 3;

    const centerX =
      CUE_START_CENTER_X +
      (CUE_END_CENTER_X - CUE_START_CENTER_X) * cue.progress;
    const topY = CUE_BASE_Y + (1 - easeEnter) * 24;
    const scale = isExiting ? 1 + 0.32 * easeExit : 0.8 + 0.2 * easeEnter;
    const alpha = isExiting
      ? Math.max(0, 1 - cue.exitProgress ** 1.25)
      : easeEnter;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(centerX, topY + CUE_POSE_H * 0.5);
    ctx.scale(scale, scale);
    ctx.translate(-CUE_POSE_W * 0.5, -CUE_POSE_H * 0.5);

    drawPose(ctx, cue.pose.keypoints, CUE_POSE_W, CUE_POSE_H, {
      threshold,
      mirror: mirrorCamera,
      point: { size: 5, color: "#22d3ee", fillColor: "#ffffff" },
      segment: { width: 2.5, color: "#f0abfc" },
    });

    ctx.restore();
  }
}
