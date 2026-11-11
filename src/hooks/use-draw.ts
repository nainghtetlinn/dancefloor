"use client";

import { useCallback, useEffect, useRef } from "react";
import type { Keypoints } from "@/stores/useMoveNetStore";

export type DrawPoseOptions = {
  /**
   * Confidence threshold required to render points and segments.
   * @default 0.3
   */
  threshold?: number;

  /**
   * Flip the rendering horizontally across the canvas.
   * @default true
   */
  mirror?: boolean;

  point?: {
    /**
     * Radius of keypoint circles in pixels.
     * @default 8
     */
    size?: number;

    /**
     * Border/stroke color of keypoint circles.
     * @default "#ffffff"
     */
    color?: string;

    /**
     * Fill color of keypoint circles.
     * @default "#000000"
     */
    fillColor?: string;
  };

  segment?: {
    /**
     * Line width of skeleton connections in pixels.
     * @default 2
     */
    width?: number;

    /**
     * Line stroke color.
     * @default "#ffffff"
     */
    color?: string;
  };
};

// MoveNet 17-keypoint COCO skeleton adjacency pairs
const ADJACENT_PAIRS: readonly [number, number][] = [
  [3, 1],
  [1, 0],
  [0, 2],
  [2, 4], // Eyes & ears
  [9, 7],
  [7, 5],
  [6, 8],
  [8, 10], // Arms
  [5, 6],
  [5, 11],
  [6, 12], // Torso
  [15, 13],
  [13, 11],
  [12, 14],
  [14, 16], // Legs
  [11, 12], // Hips
] as const;

const TWO_PI = Math.PI * 2;

/**
 * Pure, zero-allocation pose renderer.
 * Batches all segments and keypoints into at most 3 canvas draw calls per frame.
 */
export function drawPose(
  ctx: CanvasRenderingContext2D,
  keypoints: Keypoints,
  width: number,
  height: number,
  options?: DrawPoseOptions,
): void {
  const threshold = options?.threshold ?? 0.3;
  const mirror = options?.mirror ?? true;

  const pointSize = options?.point?.size ?? 8;
  const radius = pointSize * 0.5;
  const innerRadius = radius * 0.45;
  const pointColor = options?.point?.color ?? "#ffffff";
  const pointFillColor = options?.point?.fillColor ?? "#000000";

  const segmentWidth = options?.segment?.width ?? 2;
  const segmentColor = options?.segment?.color ?? "#ffffff";

  const projectX = (normX: number) => (mirror ? 1 - normX : normX) * width;
  const projectY = (normY: number) => normY * height;

  ctx.save();

  // 1. Batch-draw all valid skeleton segments in a single stroke call
  ctx.beginPath();
  ctx.lineWidth = segmentWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = segmentColor;

  for (let k = 0; k < ADJACENT_PAIRS.length; k++) {
    const [i, j] = ADJACENT_PAIRS[k];
    const kp1 = keypoints[i];
    const kp2 = keypoints[j];

    if (kp1 && kp2 && kp1[2] >= threshold && kp2[2] >= threshold) {
      ctx.moveTo(projectX(kp1[1]), projectY(kp1[0]));
      ctx.lineTo(projectX(kp2[1]), projectY(kp2[0]));
    }
  }
  ctx.stroke();

  // 2. Batch-draw all outer keypoint circles in a single fill call
  ctx.beginPath();
  ctx.fillStyle = pointColor;

  for (let i = 0; i < keypoints.length; i++) {
    const [y, x, score] = keypoints[i];
    if (score >= threshold) {
      const px = projectX(x);
      const py = projectY(y);
      ctx.moveTo(px + radius, py);
      ctx.arc(px, py, radius, 0, TWO_PI);
    }
  }
  ctx.fill();

  // 3. Batch-draw all inner keypoint cores in a single fill call
  if (pointFillColor) {
    ctx.beginPath();
    ctx.fillStyle = pointFillColor;

    for (let i = 0; i < keypoints.length; i++) {
      const [y, x, score] = keypoints[i];
      if (score >= threshold) {
        const px = projectX(x);
        const py = projectY(y);
        ctx.moveTo(px + innerRadius, py);
        ctx.arc(px, py, innerRadius, 0, TWO_PI);
      }
    }
    ctx.fill();
  }

  ctx.restore();
}

export const useDraw = (
  width: number,
  height: number,
  options?: DrawPoseOptions,
) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const optionsRef = useRef<DrawPoseOptions | undefined>(options);

  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  // Configure HiDPI canvas backing store once when dimensions change
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const dpr =
      typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const context = canvas.getContext("2d", { desynchronized: true });
    if (!context) return;

    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctxRef.current = context;
  }, [width, height]);

  const clean = useCallback(() => {
    const ctx = ctxRef.current;
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
  }, [width, height]);

  const draw = useCallback(
    (keypoints: Keypoints) => {
      const ctx = ctxRef.current;
      if (!ctx) return;
      ctx.clearRect(0, 0, width, height);
      drawPose(ctx, keypoints, width, height, optionsRef.current);
    },
    [width, height],
  );

  return { canvasRef, draw, clean };
};

export default useDraw;
