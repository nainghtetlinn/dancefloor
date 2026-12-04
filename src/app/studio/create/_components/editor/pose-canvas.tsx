"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { drawPose } from "@/hooks/use-draw";
import { KEYPOINT_CONNECTIONS } from "@/lib/skeleton-topology";
import { cn } from "@/lib/utils";
import type { Keypoints } from "@/stores/useMoveNetStore";
import { useSettingsStore } from "@/stores/useSettingsStore";
import {
  decodeSnapshotBlob,
  drawEditorBackdrop,
  releaseDecodedSnapshot,
} from "../../_lib/frame-snapshot";
import { useEditingStore } from "../../_lib/useEditingStore";
import { useRecordingStore } from "../../_lib/useRecordingStore";

const CANVAS_W = 640;
const CANVAS_H = 480;
const HIT_RADIUS = 14;
const MAX_CACHED_SNAPSHOTS = 64;

interface DragSession {
  index: number;
  startPoint: [number, number, number];
}

interface PoseCanvasProps {
  keypoints: Keypoints | null;
  prevKeypoints: Keypoints | null;
  snapshot: Blob | null;
  nextSnapshot?: Blob | null;
  isKeyPose: boolean;
  onToggleKeyPose: () => void;
}

export const PoseCanvas = ({
  keypoints,
  prevKeypoints,
  snapshot,
  nextSnapshot = null,
  isKeyPose,
  onToggleKeyPose,
}: PoseCanvasProps) => {
  const threshold = useSettingsStore((s) => s.threshold);
  const storeMirrorCamera = useSettingsStore((s) => s.mirrorCamera);
  const recordedMirror = useRecordingStore((s) => s.take?.recordedMirror);
  const mirrorCamera = recordedMirror ?? storeMirrorCamera;

  const tool = useEditingStore((s) => s.tool);
  const activeIndex = useEditingStore((s) => s.activeIndex);
  const showGhost = useEditingStore((s) => s.showGhost);
  const showSnapshot = useEditingStore((s) => s.showSnapshot);
  const setActiveIndex = useEditingStore((s) => s.setActiveIndex);
  const moveKeypointLive = useEditingStore((s) => s.moveKeypointLive);
  const commitDrag = useEditingStore((s) => s.commitDrag);
  const placeKeypoint = useEditingStore((s) => s.placeKeypoint);
  const removeKeypoint = useEditingStore((s) => s.removeKeypoint);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<DragSession | null>(null);
  const snapshotCacheRef = useRef<Map<Blob, CanvasImageSource>>(new Map());
  const pendingDecodesRef = useRef<Set<Blob>>(new Set());
  const activeSnapshotRef = useRef<Blob | null>(null);
  const mountedRef = useRef(true);

  const [dragVisual, setDragVisual] = useState<DragSession | null>(null);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [cursorNorm, setCursorNorm] = useState<[number, number] | null>(null);
  const [decodedEntry, setDecodedEntry] = useState<{
    blob: Blob;
    image: CanvasImageSource;
  } | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    const cache = snapshotCacheRef.current;
    const pending = pendingDecodesRef.current;
    return () => {
      mountedRef.current = false;
      for (const image of cache.values()) {
        releaseDecodedSnapshot(image);
      }
      cache.clear();
      pending.clear();
    };
  }, []);

  useEffect(() => {
    activeSnapshotRef.current = snapshot;
    if (!showSnapshot) return;

    const ensureDecoded = (blob: Blob | null) => {
      if (!blob) return;
      if (
        snapshotCacheRef.current.has(blob) ||
        pendingDecodesRef.current.has(blob)
      ) {
        return;
      }

      pendingDecodesRef.current.add(blob);
      void decodeSnapshotBlob(blob).then((image) => {
        pendingDecodesRef.current.delete(blob);
        if (!image) return;
        if (!mountedRef.current) {
          releaseDecodedSnapshot(image);
          return;
        }

        putCachedSnapshot(snapshotCacheRef.current, blob, image);

        if (activeSnapshotRef.current === blob) {
          setDecodedEntry({ blob, image });
        }
      });
    };

    ensureDecoded(snapshot);
    ensureDecoded(nextSnapshot);
  }, [snapshot, nextSnapshot, showSnapshot]);

  const isPlacingMissing =
    tool === "drag" &&
    activeIndex !== null &&
    keypoints !== null &&
    (keypoints[activeIndex]?.[2] ?? 0) < threshold;

  const getCanvasCoords = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;

      const scaleX = CANVAS_W / rect.width;
      const scaleY = CANVAS_H / rect.height;
      const canvasX = (clientX - rect.left) * scaleX;
      const canvasY = (clientY - rect.top) * scaleY;

      const screenNormX = clamp01(canvasX / CANVAS_W);
      const normX = mirrorCamera ? 1 - screenNormX : screenNormX;
      const normY = clamp01(canvasY / CANVAS_H);

      return { canvasX, canvasY, normX, normY };
    },
    [mirrorCamera],
  );

  const hitTest = useCallback(
    (canvasX: number, canvasY: number): number | null => {
      if (!keypoints) return null;

      // Check active keypoint first for sticky selection
      if (activeIndex !== null && keypoints[activeIndex]) {
        const [ky, kx, score] = keypoints[activeIndex];
        if (score >= threshold) {
          const px = (mirrorCamera ? 1 - kx : kx) * CANVAS_W;
          const py = ky * CANVAS_H;
          if (Math.hypot(canvasX - px, canvasY - py) <= HIT_RADIUS) {
            return activeIndex;
          }
        }
      }

      let closestIdx: number | null = null;
      let closestDist = HIT_RADIUS;

      for (let i = 0; i < keypoints.length; i++) {
        const [ky, kx, score] = keypoints[i];
        if (score < threshold) continue;
        const px = (mirrorCamera ? 1 - kx : kx) * CANVAS_W;
        const py = ky * CANVAS_H;
        const dist = Math.hypot(canvasX - px, canvasY - py);
        if (dist <= closestDist) {
          closestDist = dist;
          closestIdx = i;
        }
      }

      return closestIdx;
    },
    [keypoints, threshold, mirrorCamera, activeIndex],
  );

  // Composite all canvas visual layers in a single pass (matching editor_legacy)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const projectX = (normX: number) =>
      (mirrorCamera ? 1 - normX : normX) * CANVAS_W;
    const projectY = (normY: number) => normY * CANVAS_H;

    const snapshotImage =
      showSnapshot && snapshot
        ? (getCachedSnapshot(snapshotCacheRef.current, snapshot) ??
          (decodedEntry?.blob === snapshot ? decodedEntry.image : null))
        : null;

    // 1. Clear, Dark Background & Frame Snapshot Backdrop
    drawEditorBackdrop(ctx, CANVAS_W, CANVAS_H, snapshotImage, {
      mirror: mirrorCamera,
    });

    if (!keypoints) return;

    // 2. Previous Frame (Onion Skin) + Delta Vectors
    if (showGhost && prevKeypoints) {
      ctx.save();
      ctx.globalAlpha = 0.22;
      drawPose(ctx, prevKeypoints, CANVAS_W, CANVAS_H, {
        threshold,
        mirror: mirrorCamera,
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

    // 3. Starting point + muted joints while actively dragging a point
    if (dragVisual) {
      const [sy, sx] = dragVisual.startPoint;
      const startPx = projectX(sx);
      const startPy = projectY(sy);
      const neighbors = KEYPOINT_CONNECTIONS[dragVisual.index] ?? [];

      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = "rgba(161, 161, 170, 0.45)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (const adjIdx of neighbors) {
        const adj = keypoints[adjIdx];
        if (adj && adj[2] >= threshold) {
          ctx.moveTo(startPx, startPy);
          ctx.lineTo(projectX(adj[1]), projectY(adj[0]));
        }
      }
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(startPx, startPy, 5, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(161, 161, 170, 0.55)";
      ctx.fill();
      ctx.restore();
    }

    // 4. Current Skeleton
    drawPose(ctx, keypoints, CANVAS_W, CANVAS_H, {
      threshold,
      mirror: mirrorCamera,
      point: { size: 10 },
      segment: { width: 2 },
    });

    // 5. Placement Guides (when actively placing a missing keypoint)
    if (isPlacingMissing && activeIndex !== null && cursorNorm) {
      const [cy, cx] = cursorNorm;
      const targetPxX = projectX(cx);
      const targetPxY = projectY(cy);

      ctx.save();
      ctx.setLineDash([3, 4]);
      ctx.strokeStyle = "rgba(236, 72, 153, 0.85)";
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

    // 6. Overlays & Hit-targets
    const draggingIndex = dragVisual?.index ?? null;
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
    snapshot,
    decodedEntry,
    showGhost,
    showSnapshot,
    threshold,
    mirrorCamera,
    tool,
    activeIndex,
    hoveredIndex,
    dragVisual,
    cursorNorm,
    isPlacingMissing,
  ]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!keypoints || e.button !== 0) return;

    const coords = getCanvasCoords(e.clientX, e.clientY);
    if (!coords) return;

    const hit = hitTest(coords.canvasX, coords.canvasY);

    if (tool === "remove") {
      if (hit !== null) {
        removeKeypoint(hit, threshold);
        setHoveredIndex(null);
      }
      return;
    }

    if (isPlacingMissing && activeIndex !== null) {
      placeKeypoint(activeIndex, coords.normY, coords.normX);
      setCursorNorm(null);
      return;
    }

    if (hit !== null) {
      const kp = keypoints[hit];
      if (!kp || kp[2] < threshold) return;

      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {}

      const session: DragSession = {
        index: hit,
        startPoint: [kp[0], kp[1], kp[2]],
      };
      dragRef.current = session;
      setDragVisual(session);
      setActiveIndex(hit);
      useEditingStore.temporal.getState().pause();
    } else {
      setActiveIndex(null);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!keypoints) return;
    const coords = getCanvasCoords(e.clientX, e.clientY);
    if (!coords) return;

    setCursorNorm([coords.normY, coords.normX]);

    if (dragRef.current) {
      moveKeypointLive(dragRef.current.index, coords.normY, coords.normX);
      return;
    }

    setHoveredIndex(hitTest(coords.canvasX, coords.canvasY));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const session = dragRef.current;
    if (!session) return;

    dragRef.current = null;
    setDragVisual(null);
    setActiveIndex(null);

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {}

    const coords = getCanvasCoords(e.clientX, e.clientY);
    if (coords) {
      commitDrag(session.index, session.startPoint, coords.normY, coords.normX);
    } else {
      commitDrag(
        session.index,
        session.startPoint,
        session.startPoint[0],
        session.startPoint[1],
      );
    }
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const session = dragRef.current;
    if (session) {
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {}
      commitDrag(
        session.index,
        session.startPoint,
        session.startPoint[0],
        session.startPoint[1],
      );
    }
    dragRef.current = null;
    setDragVisual(null);
    setActiveIndex(null);
    setHoveredIndex(null);
    setCursorNorm(null);
  };

  const handlePointerLeave = () => {
    if (!dragRef.current) {
      setHoveredIndex(null);
      setCursorNorm(null);
    }
  };

  const cursorClass =
    tool === "remove"
      ? hoveredIndex !== null
        ? "cursor-pointer"
        : "cursor-not-allowed"
      : dragVisual
        ? "cursor-grabbing"
        : hoveredIndex !== null
          ? "cursor-grab"
          : isPlacingMissing
            ? "cursor-crosshair"
            : "cursor-default";

  return (
    <div className="relative w-full max-w-[640px] select-none lg:w-[640px] lg:shrink-0">
      <canvas
        ref={canvasRef}
        width={CANVAS_W}
        height={CANVAS_H}
        className={cn(
          "aspect-[4/3] w-full touch-none rounded-lg border border-border/70 shadow-inner",
          cursorClass,
        )}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onPointerLeave={handlePointerLeave}
      />

      {/* Key pose checkbox — top-right corner overlay */}
      <div
        className="absolute top-2.5 right-2.5 flex items-center gap-1.5 p-1"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <Checkbox
          id="key-pose-checkbox-overlay"
          checked={isKeyPose}
          onCheckedChange={onToggleKeyPose}
        />
        <Label
          htmlFor="key-pose-checkbox-overlay"
          className="cursor-pointer select-none font-medium text-white text-xs"
        >
          Key pose
        </Label>
      </div>
    </div>
  );
};

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function getCachedSnapshot(
  cache: Map<Blob, CanvasImageSource>,
  blob: Blob,
): CanvasImageSource | null {
  const image = cache.get(blob);
  if (!image) return null;
  cache.delete(blob);
  cache.set(blob, image);
  return image;
}

function putCachedSnapshot(
  cache: Map<Blob, CanvasImageSource>,
  blob: Blob,
  image: CanvasImageSource,
): void {
  cache.delete(blob);
  cache.set(blob, image);
  while (cache.size > MAX_CACHED_SNAPSHOTS) {
    const oldest = cache.entries().next().value;
    if (!oldest) break;
    cache.delete(oldest[0]);
    releaseDecodedSnapshot(oldest[1]);
  }
}
