"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { drawPose } from "@/hooks/use-draw";
import { cn } from "@/lib/utils";
import type { Keypoints } from "@/stores/useMoveNetStore";
import {
  CANVAS_H,
  CANVAS_W,
  HIT_RADIUS,
  KEYPOINT_CONNECTIONS,
} from "./constants";
import type { TakeEditorSession } from "./take-editor-session";

export interface EditorCanvasProps {
  session: TakeEditorSession;
  displayKeypoints?: Keypoints | null;
  prevKeypoints?: Keypoints | null;
  showPrevFrame: boolean;
  threshold: number;
  mirror: boolean;
}

export function EditorCanvas({
  session,
  displayKeypoints,
  prevKeypoints,
  showPrevFrame,
  threshold,
  mirror,
}: EditorCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragIndexRef = useRef<number | null>(null);
  const isDraggingRef = useRef(false);

  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [cursorNorm, setCursorNorm] = useState<[number, number] | null>(null);
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);

  const keypoints = displayKeypoints ?? session.currentFrame.keypoints;
  const tool = session.tool;
  const activeIndex = session.activeIndex;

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
        const [cy, cx, cScore] = keypoints[i] ?? [0, 0, 0];
        const [py, px, pScore] = prevKeypoints[i] ?? [0, 0, 0];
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

    // 3. Draw Placement Guides ONLY when actively placing a missing keypoint
    const isPlacingMissing =
      activeIndex !== null &&
      keypoints[activeIndex] &&
      keypoints[activeIndex][2] < threshold;

    if (isPlacingMissing && cursorNorm) {
      const [cy, cx] = cursorNorm;
      const targetPxX = projectX(cx);
      const targetPxY = projectY(cy);

      ctx.save();
      ctx.setLineDash([3, 4]);
      ctx.strokeStyle = "rgba(236, 72, 153, 0.85)"; // Vibrant Primary Pink
      ctx.lineWidth = 1.75;

      const neighbors = KEYPOINT_CONNECTIONS[activeIndex] ?? [];
      for (const nIdx of neighbors) {
        const [ny, nx, nScore] = keypoints[nIdx] ?? [0, 0, 0];
        if (nScore >= threshold) {
          ctx.beginPath();
          ctx.moveTo(targetPxX, targetPxY);
          ctx.lineTo(projectX(nx), projectY(ny));
          ctx.stroke();
        }
      }

      ctx.fillStyle = "rgba(236, 72, 153, 0.4)";
      ctx.beginPath();
      ctx.arc(targetPxX, targetPxY, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 4. Overlays & Hit-targets
    for (let i = 0; i < keypoints.length; i++) {
      const [y, x, score] = keypoints[i] ?? [0, 0, 0];
      const isVisible = score >= threshold;
      if (!isVisible && i !== activeIndex) continue;

      const px = projectX(x);
      const py = projectY(y);
      const isHovered = hoveredIndex === i;
      const isActive = activeIndex === i;
      const isCurrentlyDragged = draggingIndex === i;

      if (isActive || isHovered || isCurrentlyDragged) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(px, py, 14, 0, Math.PI * 2);

        if (tool === "remove") {
          ctx.strokeStyle = "rgba(239, 68, 68, 0.9)";
          ctx.fillStyle = "rgba(239, 68, 68, 0.25)";
        } else {
          ctx.strokeStyle = isActive
            ? "rgba(236, 72, 153, 1)"
            : "rgba(255, 255, 255, 0.9)";
          ctx.fillStyle = isActive
            ? "rgba(236, 72, 153, 0.3)"
            : "rgba(255, 255, 255, 0.15)";
        }

        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.fill();
        ctx.restore();
      }

      if (tool === "remove" && (isHovered || isActive)) {
        ctx.save();
        ctx.strokeStyle = "rgba(239, 68, 68, 1)";
        ctx.lineWidth = 2;
        const s = 4.5;
        ctx.beginPath();
        ctx.moveTo(px - s, py - s);
        ctx.lineTo(px + s, py + s);
        ctx.moveTo(px + s, py - s);
        ctx.lineTo(px - s, py + s);
        ctx.stroke();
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
    draggingIndex,
    cursorNorm,
  ]);

  const getCanvasCoords = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      const clientX = e.clientX - rect.left;
      const clientY = e.clientY - rect.top;

      const scaleX = CANVAS_W / rect.width;
      const scaleY = CANVAS_H / rect.height;

      const canvasX = clientX * scaleX;
      const canvasY = clientY * scaleY;

      const normX = mirror ? 1 - canvasX / CANVAS_W : canvasX / CANVAS_W;
      const normY = canvasY / CANVAS_H;

      return {
        canvasX,
        canvasY,
        normX: Math.max(0, Math.min(1, normX)),
        normY: Math.max(0, Math.min(1, normY)),
      };
    },
    [mirror],
  );

  const hitTestKeypoint = useCallback(
    (canvasX: number, canvasY: number): number | null => {
      let closestIdx: number | null = null;
      let closestDist = HIT_RADIUS;

      for (let i = 0; i < keypoints.length; i++) {
        const [y, x, score] = keypoints[i] ?? [0, 0, 0];
        if (score < threshold && i !== activeIndex) continue;

        const px = (mirror ? 1 - x : x) * CANVAS_W;
        const py = y * CANVAS_H;
        const dist = Math.hypot(canvasX - px, canvasY - py);

        if (dist <= closestDist) {
          closestDist = dist;
          closestIdx = i;
        }
      }
      return closestIdx;
    },
    [keypoints, threshold, mirror, activeIndex],
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const coords = getCanvasCoords(e);
      if (!coords) return;

      const hit = hitTestKeypoint(coords.canvasX, coords.canvasY);

      if (tool === "remove") {
        if (hit !== null) {
          session.removeKeypoint(hit);
          setHoveredIndex(null);
        }
        return;
      }

      // Drag mode: click on point to move it
      if (hit !== null) {
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {}
        session.beginDrag();
        dragIndexRef.current = hit;
        isDraggingRef.current = true;
        setDraggingIndex(hit);
        session.selectKeypoint(hit);
      } else if (
        activeIndex !== null &&
        keypoints[activeIndex] &&
        keypoints[activeIndex][2] < threshold
      ) {
        // Place missing keypoint that was selected from inspector
        session.placeMissingKeypoint(activeIndex, coords.normY, coords.normX);
      } else {
        session.selectKeypoint(null);
      }
    },
    [
      getCanvasCoords,
      hitTestKeypoint,
      tool,
      activeIndex,
      keypoints,
      threshold,
      session,
    ],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const coords = getCanvasCoords(e);
      if (!coords) return;

      setCursorNorm([coords.normY, coords.normX]);

      // Move keypoint while dragging
      if (isDraggingRef.current && dragIndexRef.current !== null) {
        session.moveKeypoint(dragIndexRef.current, coords.normY, coords.normX);
        return;
      }

      const hit = hitTestKeypoint(coords.canvasX, coords.canvasY);
      setHoveredIndex(hit);
    },
    [getCanvasCoords, hitTestKeypoint, session],
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      // Releasing the click places the point
      if (isDraggingRef.current && dragIndexRef.current !== null) {
        const coords = getCanvasCoords(e);
        if (coords) {
          session.moveKeypoint(
            dragIndexRef.current,
            coords.normY,
            coords.normX,
          );
        }
        try {
          e.currentTarget.releasePointerCapture(e.pointerId);
        } catch {}
        session.endDrag();
        isDraggingRef.current = false;
        dragIndexRef.current = null;
        setDraggingIndex(null);
        session.selectKeypoint(null);
        return;
      }

      session.endDrag();
      isDraggingRef.current = false;
      dragIndexRef.current = null;
      setDraggingIndex(null);
    },
    [getCanvasCoords, session],
  );

  const handlePointerCancel = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (isDraggingRef.current && dragIndexRef.current !== null) {
        try {
          e.currentTarget.releasePointerCapture(e.pointerId);
        } catch {}
      }
      session.endDrag();
      isDraggingRef.current = false;
      dragIndexRef.current = null;
      setDraggingIndex(null);
      session.selectKeypoint(null);
      setHoveredIndex(null);
      setCursorNorm(null);
    },
    [session],
  );

  const handlePointerLeave = useCallback(() => {
    if (!isDraggingRef.current) {
      setHoveredIndex(null);
      setCursorNorm(null);
    }
  }, []);

  const getCursorClass = () => {
    if (tool === "remove") return "cursor-not-allowed";
    if (draggingIndex !== null) return "cursor-grabbing";
    if (hoveredIndex !== null) return "cursor-grab";
    if (
      activeIndex !== null &&
      keypoints[activeIndex] &&
      keypoints[activeIndex][2] < threshold
    ) {
      return "cursor-crosshair";
    }
    return "cursor-default";
  };

  return (
    <div className="relative mx-auto flex w-full max-w-[640px] select-none flex-col items-center">
      <canvas
        ref={canvasRef}
        width={CANVAS_W}
        height={CANVAS_H}
        className={cn(
          "aspect-[4/3] w-full touch-none rounded-lg border border-border/70 shadow-inner",
          getCursorClass(),
        )}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onPointerLeave={handlePointerLeave}
      />
    </div>
  );
}
