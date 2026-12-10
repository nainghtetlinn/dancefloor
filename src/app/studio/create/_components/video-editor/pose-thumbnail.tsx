"use client";

import { useEffect, useRef } from "react";
import { drawPose } from "@/hooks/use-draw";
import type { Keypoints } from "@/stores/useMoveNetStore";

interface PoseThumbnailProps {
  keypoints: Keypoints;
  width?: number;
  height?: number;
  threshold: number;
}

export function PoseThumbnail({
  keypoints,
  width = 80,
  height = 60,
  threshold,
}: PoseThumbnailProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#0a0a0a";
    ctx.fillRect(0, 0, width, height);

    drawPose(ctx, keypoints, width, height, {
      threshold,
      mirror: false,
      point: { size: 5 },
      segment: { width: 1.5 },
    });
  }, [keypoints, width, height, threshold]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      className="bg-black"
      style={{ width, height }}
    />
  );
}
