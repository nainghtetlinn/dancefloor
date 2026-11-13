"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { drawPose } from "@/hooks/use-draw";
import { cn } from "@/lib/utils";
import type { Keypoints } from "@/stores/useMoveNetStore";
import {
  CANVAS_H,
  CANVAS_W,
  type EditorTool,
  HIT_RADIUS,
  KEYPOINT_CONNECTIONS,
  KEYPOINT_NAMES,
} from "./constants";

export interface EditorCanvasProps {
  keypoints: Keypoints;
  prevKeypoints?: Keypoints | null;
  showPrevFrame: boolean;
  threshold: number;
  mirror: boolean;
  tool: EditorTool;
  activeIndex: number | null;
  onSelectKeypoint: (index: number | null) => void;
  onKeypointMove: (index: number, y: number, x: number) => void;
  onKeypointPlace: (index: number, y: number, x: number) => void;
  onKeypointRemove: (index: number) => void;
}

export function EditorCanvas({
  keypoints,
  prevKeypoints,
  showPrevFrame,
  threshold,
  mirror,
  tool,
  activeIndex,
  onSelectKeypoint,
  onKeypointMove,
  onKeypointPlace,
  onKeypointRemove,
}: EditorCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragIndexRef = useRef<number | null>(null);
  const isDraggingRef = useRef(false);
  const isPlacingRef = useRef(false);

  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [cursorNorm, setCursorNorm] = useState<[number, number] | null>(null);
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.fillStyle = "#0a0a0a";
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    const projectX = (normX: number) => (mirror ? 1 - normX : normX) * CANVAS_W;
    const projectY = (normY: number) => normY * CANVAS_H;

    // 1. Draw Previous Frame (Onion Skin) + Delta Vectors
    if (showPrevFrame && prevKeypoints) {
      ctx.save();
      ctx.globalAlpha = 0.22;
      drawPose(ctx, prevKeypoints, CANVAS_W, CANVAS_H, {
        threshold,
        mirror,
        point: { size: 7 },
        segment: { width: 2 },
      });
      ctx.restore();

      ctx.save();
      ctx.setLineDash([2, 3]);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
      ctx.lineWidth = 1.25;
      for (let i = 0; i < keypoints.length; i++) {
        const [cy, cx, cScore] = keypoints[i];
        const [py, px, pScore] = prevKeypoints[i];
        if (cScore >= threshold && pScore >= threshold) {
          ctx.beginPath();
          ctx.moveTo(projectX(px), projectY(py));
          ctx.lineTo(projectX(cx), projectY(cy));
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // 2. Draw Current Skeleton
    drawPose(ctx, keypoints, CANVAS_W, CANVAS_H, {
      threshold,
      mirror,
      point: { size: 10 },
      segment: { width: 2 },
    });

    // 3. Highlight active keypoint (when armed from inspector and valid)
    if (activeIndex !== null && draggingIndex === null) {
      const [y, x, score] = keypoints[activeIndex];
      if (score >= threshold) {
        const px = projectX(x);
        const py = projectY(y);
        ctx.save();
        ctx.strokeStyle = "oklch(0.858 0.135 199)";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(px, py, 13, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 4. Highlight hovered keypoint target ring in Remove mode
    if (
      tool === "remove" &&
      hoveredIndex !== null &&
      draggingIndex === null &&
      keypoints[hoveredIndex]?.[2] >= threshold
    ) {
      const [y, x] = keypoints[hoveredIndex];
      const px = projectX(x);
      const py = projectY(y);
      ctx.save();
      ctx.strokeStyle = "rgb(248, 113, 113)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(px, py, 13, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 5. Draw Ghost Preview when dragging OR when an active keypoint is armed
    const ghostIndex =
      draggingIndex !== null
        ? draggingIndex
        : hoveredIndex === null
          ? activeIndex
          : null;

    if (ghostIndex !== null && cursorNorm !== null) {
      const [cy, cx] = cursorNorm;
      const gx = projectX(cx);
      const gy = projectY(cy);

      const neighbors = KEYPOINT_CONNECTIONS[ghostIndex] ?? [];
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = "oklch(0.858 0.135 199 / 0.65)";
      ctx.lineWidth = 2;
      for (const nIdx of neighbors) {
        const [ny, nx, nScore] = keypoints[nIdx];
        if (nScore >= threshold) {
          ctx.beginPath();
          ctx.moveTo(projectX(nx), projectY(ny));
          ctx.lineTo(gx, gy);
          ctx.stroke();
        }
      }
      ctx.restore();

      ctx.save();
      ctx.fillStyle = "oklch(0.858 0.135 199 / 0.35)";
      ctx.strokeStyle = "oklch(0.858 0.135 199)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(gx, gy, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const label =
        draggingIndex !== null
          ? KEYPOINT_NAMES[ghostIndex]
          : `${KEYPOINT_NAMES[ghostIndex]} (R-Click to cancel)`;
      ctx.font = "bold 11px sans-serif";
      const metrics = ctx.measureText(label);
      const padX = 7;
      const boxW = metrics.width + padX * 2;
      const boxH = 22;
      let lx = gx - boxW / 2;
      let ly = gy - 20 - boxH;
      lx = Math.max(4, Math.min(CANVAS_W - boxW - 4, lx));
      ly = Math.max(4, Math.min(CANVAS_H - boxH - 4, ly));

      ctx.fillStyle = "rgba(10, 10, 10, 0.88)";
      ctx.beginPath();
      ctx.roundRect(lx, ly, boxW, boxH, 5);
      ctx.fill();
      ctx.strokeStyle = "oklch(0.858 0.135 199 / 0.6)";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = "oklch(0.858 0.135 199)";
      ctx.textBaseline = "middle";
      ctx.fillText(label, lx + padX, ly + boxH / 2);
      ctx.restore();
    }

    // 6. Draw hover tooltip when hovering a valid keypoint
    if (
      hoveredIndex !== null &&
      draggingIndex === null &&
      KEYPOINT_NAMES[hoveredIndex]
    ) {
      const [y, x, score] = keypoints[hoveredIndex];
      if (score >= threshold) {
        const px = projectX(x);
        const py = projectY(y);
        const label = `${KEYPOINT_NAMES[hoveredIndex]}`;

        ctx.save();
        ctx.font = "bold 11px sans-serif";
        const metrics = ctx.measureText(label);
        const padX = 6;
        const padY = 4;
        const boxW = metrics.width + padX * 2;
        const boxH = 16 + padY * 2;
        const offsetY = -18;

        let lx = px - boxW / 2;
        let ly = py + offsetY - boxH;
        lx = Math.max(2, Math.min(CANVAS_W - boxW - 2, lx));
        ly = Math.max(2, Math.min(CANVAS_H - boxH - 2, ly));

        ctx.fillStyle = "rgba(0, 0, 0, 0.85)";
        ctx.beginPath();
        ctx.roundRect(lx, ly, boxW, boxH, 4);
        ctx.fill();

        ctx.fillStyle = tool === "remove" ? "#fca5a5" : "#fff";
        ctx.textBaseline = "middle";
        ctx.fillText(label, lx + padX, ly + boxH / 2);
        ctx.restore();
      }
    }
  }, [
    keypoints,
    prevKeypoints,
    showPrevFrame,
    threshold,
    mirror,
    tool,
    activeIndex,
    hoveredIndex,
    cursorNorm,
    draggingIndex,
  ]);

  const toNorm = useCallback(
    (e: PointerEvent): [number, number] => {
      const canvas = canvasRef.current!;
      const rect = canvas.getBoundingClientRect();
      const cx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const cy = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      const nx = mirror ? 1 - cx : cx;
      return [cy, nx];
    },
    [mirror],
  );

  const findHit = useCallback(
    (e: PointerEvent): number | null => {
      const canvas = canvasRef.current!;
      const rect = canvas.getBoundingClientRect();
      const normCx = (e.clientX - rect.left) / rect.width;
      const normCy = (e.clientY - rect.top) / rect.height;
      const hitRadiusNorm = HIT_RADIUS / rect.width;

      let best: number | null = null;
      let bestDist = hitRadiusNorm;

      for (let i = 0; i < keypoints.length; i++) {
        const [y, x, score] = keypoints[i];
        if (score < threshold) continue;
        const px = mirror ? 1 - x : x;
        const py = y;
        const dist = Math.hypot(normCx - px, normCy - py);
        if (dist < bestDist) {
          bestDist = dist;
          best = i;
        }
      }

      return best;
    },
    [keypoints, mirror, threshold],
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      e.stopPropagation();
      const nativeEvent = e.nativeEvent;

      // Right-click (button 2): strictly cancels an armed keypoint placement
      if (e.button === 2) {
        if (activeIndex !== null) {
          onSelectKeypoint(null);
        }
        return;
      }

      if (e.button !== 0) return;

      const hit = findHit(nativeEvent);

      // 1. Clicking an existing point
      if (hit !== null) {
        if (tool === "remove") {
          onKeypointRemove(hit);
          setHoveredIndex(null);
          return;
        }

        // Drag mode
        if (activeIndex === hit) {
          onSelectKeypoint(null);
        }
        setCursorNorm(toNorm(nativeEvent));
        setDraggingIndex(hit);
        dragIndexRef.current = hit;
        isDraggingRef.current = true;
        isPlacingRef.current = false;
        (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId);
        return;
      }

      // 2. Placing an armed keypoint from the sidebar
      if (activeIndex !== null) {
        setCursorNorm(toNorm(nativeEvent));
        setDraggingIndex(activeIndex);
        dragIndexRef.current = activeIndex;
        isDraggingRef.current = true;
        isPlacingRef.current = true;
        (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId);
      }
    },
    [findHit, tool, activeIndex, toNorm, onSelectKeypoint, onKeypointRemove],
  );

  const handleContextMenu = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      e.preventDefault();
      e.stopPropagation();
    },
    [],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      e.stopPropagation();
      const nativeEvent = e.nativeEvent;
      const normPos = toNorm(nativeEvent);
      setCursorNorm(normPos);

      if (!isDraggingRef.current) {
        const hit = findHit(nativeEvent);
        setHoveredIndex(hit);
      }
    },
    [toNorm, findHit],
  );

  const handlePointerLeave = useCallback(() => {
    setHoveredIndex(null);
    setCursorNorm(null);
  }, []);

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      e.stopPropagation();
      if (isDraggingRef.current && dragIndexRef.current !== null) {
        const [ny, nx] = toNorm(e.nativeEvent);
        if (isPlacingRef.current) {
          onKeypointPlace(dragIndexRef.current, ny, nx);
        } else {
          onKeypointMove(dragIndexRef.current, ny, nx);
        }
      }
      isPlacingRef.current = false;
      isDraggingRef.current = false;
      dragIndexRef.current = null;
      setDraggingIndex(null);
    },
    [toNorm, onKeypointPlace, onKeypointMove],
  );

  return (
    <canvas
      ref={canvasRef}
      width={CANVAS_W}
      height={CANVAS_H}
      style={{ aspectRatio: `${CANVAS_W}/${CANVAS_H}`, touchAction: "none" }}
      className={cn(
        "w-full rounded-lg border border-border bg-neutral-950",
        draggingIndex !== null
          ? "cursor-grabbing"
          : hoveredIndex !== null
            ? tool === "remove"
              ? "cursor-pointer"
              : "cursor-grab"
            : activeIndex !== null
              ? "cursor-crosshair"
              : "cursor-default",
      )}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerLeave}
      onContextMenu={handleContextMenu}
    />
  );
}
