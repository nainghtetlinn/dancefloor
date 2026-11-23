"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import type { Keypoints } from "@/stores/useMoveNetStore";
import { hitTestKeypoint, toNormalizedCoords } from "./canvas-viewport";
import { CANVAS_H, CANVAS_W, HIT_RADIUS } from "./constants";
import { renderEditorFrame } from "./editor-frame-compositor";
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

  // Composite all canvas visual layers in a single pass
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    renderEditorFrame(ctx, {
      width: CANVAS_W,
      height: CANVAS_H,
      threshold,
      mirror,
      tool,
      keypoints,
      prevKeypoints,
      showPrevFrame,
      activeIndex,
      hoveredIndex,
      draggingIndex,
      cursorNorm,
    });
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
      return toNormalizedCoords(
        e.clientX,
        e.clientY,
        canvas.getBoundingClientRect(),
        CANVAS_W,
        CANVAS_H,
        mirror,
      );
    },
    [mirror],
  );

  const hitTest = useCallback(
    (canvasX: number, canvasY: number): number | null => {
      return hitTestKeypoint(canvasX, canvasY, keypoints, {
        width: CANVAS_W,
        height: CANVAS_H,
        threshold,
        mirror,
        hitRadius: HIT_RADIUS,
        activeIndex,
      });
    },
    [keypoints, threshold, mirror, activeIndex],
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const coords = getCanvasCoords(e);
      if (!coords) return;

      const hit = hitTest(coords.canvasX, coords.canvasY);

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
      hitTest,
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

      const hit = hitTest(coords.canvasX, coords.canvasY);
      setHoveredIndex(hit);
    },
    [getCanvasCoords, hitTest, session],
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      // Releasing the pointer finalizes the drag stroke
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
