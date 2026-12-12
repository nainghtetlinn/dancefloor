"use client";

import { Loader2 } from "lucide-react";
import {
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { drawPose } from "@/hooks/use-draw";
import { KEYPOINT_CONNECTIONS } from "@/lib/skeleton-topology";
import { cn } from "@/lib/utils";
import type { Keypoints } from "@/stores/useMoveNetStore";
import { useSettingsStore } from "@/stores/useSettingsStore";
import {
  type EditorKeyPose,
  useVideoTrackStore,
} from "../../_lib/useVideoTrackStore";

const CANVAS_BASE_HEIGHT = 480;
const HIT_RADIUS = 14;
const ACTIVE_POSE_TOLERANCE_SEC = 0.08;
const REMOVE_CROSS_HALF_SIZE = 4.5;

interface DragSession {
  index: number;
  startPoint: [number, number, number];
}

interface VideoPoseCanvasProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  videoUrl: string;
  videoWidth: number;
  videoHeight: number;
  duration: number;
  currentTime: number;
  isPlaying: boolean;
  selectedPose: EditorKeyPose | null;
  prevPose: EditorKeyPose | null;
  isDetectingSelected: boolean;
  isCurrentFrameKeyPose: boolean;
  onToggleCurrentFrameKeyPose: (checked: boolean) => void;
}

export function VideoPoseCanvas({
  videoRef,
  videoUrl,
  videoWidth,
  videoHeight,
  duration,
  currentTime,
  isPlaying,
  selectedPose,
  prevPose,
  isDetectingSelected,
  isCurrentFrameKeyPose,
  onToggleCurrentFrameKeyPose,
}: VideoPoseCanvasProps) {
  const threshold = useSettingsStore((s) => s.threshold);

  const tool = useVideoTrackStore((s) => s.tool);
  const activeKeypointIndex = useVideoTrackStore((s) => s.activeKeypointIndex);
  const showGhost = useVideoTrackStore((s) => s.showGhost);
  const setActiveKeypointIndex = useVideoTrackStore(
    (s) => s.setActiveKeypointIndex,
  );
  const startDrag = useVideoTrackStore((s) => s.startDrag);
  const moveKeypointLive = useVideoTrackStore((s) => s.moveKeypointLive);
  const commitDrag = useVideoTrackStore((s) => s.commitDrag);
  const placeKeypoint = useVideoTrackStore((s) => s.placeKeypoint);
  const removeKeypoint = useVideoTrackStore((s) => s.removeKeypoint);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<DragSession | null>(null);

  const [dragVisual, setDragVisual] = useState<DragSession | null>(null);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [cursorNorm, setCursorNorm] = useState<[number, number] | null>(null);

  const aspectRatio =
    videoWidth > 0 && videoHeight > 0 ? videoWidth / videoHeight : 4 / 3;
  const canvasW = Math.max(180, Math.round(CANVAS_BASE_HEIGHT * aspectRatio));

  const isSyncedToSelectedPose =
    selectedPose !== null &&
    !isPlaying &&
    Math.abs(currentTime - selectedPose.timestamp) <= ACTIVE_POSE_TOLERANCE_SEC;

  const keypoints: Keypoints | null = isSyncedToSelectedPose
    ? selectedPose.keypoints
    : null;
  const prevKeypoints: Keypoints | null = isSyncedToSelectedPose
    ? (prevPose?.keypoints ?? null)
    : null;

  const isPlacingMissing =
    isSyncedToSelectedPose &&
    tool === "drag" &&
    activeKeypointIndex !== null &&
    (keypoints?.[activeKeypointIndex]?.[2] ?? 0) < threshold;

  const getCanvasCoords = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;

      const scaleX = canvasW / rect.width;
      const scaleY = CANVAS_BASE_HEIGHT / rect.height;
      const canvasX = (clientX - rect.left) * scaleX;
      const canvasY = (clientY - rect.top) * scaleY;

      const normX = clamp01(canvasX / canvasW);
      const normY = clamp01(canvasY / CANVAS_BASE_HEIGHT);

      return { canvasX, canvasY, normX, normY };
    },
    [canvasW],
  );

  const hitTest = useCallback(
    (canvasX: number, canvasY: number): number | null => {
      if (!keypoints) return null;

      if (activeKeypointIndex !== null && keypoints[activeKeypointIndex]) {
        const [ky, kx, score] = keypoints[activeKeypointIndex];
        if (score >= threshold) {
          const px = kx * canvasW;
          const py = ky * CANVAS_BASE_HEIGHT;
          if (Math.hypot(canvasX - px, canvasY - py) <= HIT_RADIUS) {
            return activeKeypointIndex;
          }
        }
      }

      let closestIdx: number | null = null;
      let closestDist = HIT_RADIUS;

      for (let i = 0; i < keypoints.length; i++) {
        const [ky, kx, score] = keypoints[i];
        if (score < threshold) continue;
        const px = kx * canvasW;
        const py = ky * CANVAS_BASE_HEIGHT;
        const dist = Math.hypot(canvasX - px, canvasY - py);
        if (dist <= closestDist) {
          closestDist = dist;
          closestIdx = i;
        }
      }

      return closestIdx;
    },
    [keypoints, threshold, activeKeypointIndex, canvasW],
  );

  // Draw unmirrored skeleton overlay directly over the transparent canvas above <video>
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, canvasW, CANVAS_BASE_HEIGHT);
    if (!keypoints && !isPlacingMissing) return;

    const projectX = (normX: number) => normX * canvasW;
    const projectY = (normY: number) => normY * CANVAS_BASE_HEIGHT;

    // 1. Previous Key Pose (Onion Skin) + Delta Vectors
    if (keypoints && showGhost && prevKeypoints) {
      ctx.save();
      ctx.globalAlpha = 0.28;
      drawPose(ctx, prevKeypoints, canvasW, CANVAS_BASE_HEIGHT, {
        threshold,
        mirror: false,
        point: { size: 7 },
        segment: { width: 2 },
      });
      ctx.restore();

      ctx.save();
      ctx.setLineDash([2, 3]);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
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

    // 2. Drag starting anchor + muted dashed bones
    if (keypoints && dragVisual) {
      const [sy, sx] = dragVisual.startPoint;
      const startPx = projectX(sx);
      const startPy = projectY(sy);
      const neighbors = KEYPOINT_CONNECTIONS[dragVisual.index] ?? [];

      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = "rgba(161, 161, 170, 0.55)";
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
      ctx.fillStyle = "rgba(161, 161, 170, 0.65)";
      ctx.fill();
      ctx.restore();
    }

    // 3. Active Key Pose skeleton (strictly unmirrored)
    if (keypoints) {
      drawPose(ctx, keypoints, canvasW, CANVAS_BASE_HEIGHT, {
        threshold,
        mirror: false,
        point: { size: 10 },
        segment: { width: 2.25 },
      });
    }

    // 4. Placement guide when placing a missing keypoint
    if (isPlacingMissing && activeKeypointIndex !== null && cursorNorm) {
      const [cy, cx] = cursorNorm;
      const targetPxX = projectX(cx);
      const targetPxY = projectY(cy);

      ctx.save();
      ctx.setLineDash([3, 4]);
      ctx.strokeStyle = "rgba(236, 72, 153, 0.9)";
      ctx.lineWidth = 1.75;

      const neighbors = KEYPOINT_CONNECTIONS[activeKeypointIndex] ?? [];
      for (const nIdx of neighbors) {
        const [ny, nx, nScore] = keypoints?.[nIdx] ?? [0, 0, 0];
        if (nScore >= threshold) {
          ctx.beginPath();
          ctx.moveTo(targetPxX, targetPxY);
          ctx.lineTo(projectX(nx), projectY(ny));
          ctx.stroke();
        }
      }

      ctx.fillStyle = "rgba(236, 72, 153, 0.45)";
      ctx.beginPath();
      ctx.arc(targetPxX, targetPxY, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (!keypoints) return;

    // 5. Overlays & hit-targets
    const draggingIndex = dragVisual?.index ?? null;
    for (let i = 0; i < keypoints.length; i++) {
      const [y, x, score] = keypoints[i] ?? [0, 0, 0];
      const isVisible = score >= threshold;
      if (!isVisible && i !== activeKeypointIndex) continue;

      const px = projectX(x);
      const py = projectY(y);
      const isHovered = hoveredIndex === i;
      const isActive = activeKeypointIndex === i;
      const isCurrentlyDragged = draggingIndex === i;

      if (isActive || isHovered || isCurrentlyDragged) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(px, py, 14, 0, Math.PI * 2);

        if (tool === "remove") {
          ctx.strokeStyle = "rgba(239, 68, 68, 0.95)";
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
        ctx.beginPath();
        ctx.moveTo(px - REMOVE_CROSS_HALF_SIZE, py - REMOVE_CROSS_HALF_SIZE);
        ctx.lineTo(px + REMOVE_CROSS_HALF_SIZE, py + REMOVE_CROSS_HALF_SIZE);
        ctx.moveTo(px + REMOVE_CROSS_HALF_SIZE, py - REMOVE_CROSS_HALF_SIZE);
        ctx.lineTo(px - REMOVE_CROSS_HALF_SIZE, py + REMOVE_CROSS_HALF_SIZE);
        ctx.stroke();
        ctx.restore();
      }
    }
  }, [
    canvasW,
    keypoints,
    prevKeypoints,
    showGhost,
    threshold,
    tool,
    activeKeypointIndex,
    hoveredIndex,
    dragVisual,
    cursorNorm,
    isPlacingMissing,
  ]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isSyncedToSelectedPose || e.button !== 0) return;
    const coords = getCanvasCoords(e.clientX, e.clientY);
    if (!coords) return;

    if (isPlacingMissing && activeKeypointIndex !== null) {
      placeKeypoint(activeKeypointIndex, coords.normY, coords.normX);
      setCursorNorm(null);
      return;
    }

    if (!keypoints) return;

    const hit = hitTest(coords.canvasX, coords.canvasY);

    if (tool === "remove") {
      if (hit !== null) {
        removeKeypoint(hit, threshold);
        setHoveredIndex(null);
      }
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
      startDrag(hit);
    } else {
      setActiveKeypointIndex(null);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isSyncedToSelectedPose) return;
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
    setActiveKeypointIndex(null);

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
    setActiveKeypointIndex(null);
    setHoveredIndex(null);
    setCursorNorm(null);
  };

  const handlePointerLeave = () => {
    if (!dragRef.current) {
      setHoveredIndex(null);
      setCursorNorm(null);
    }
  };

  const cursorClass = !keypoints
    ? "cursor-default"
    : tool === "remove"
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
    <div className="flex w-full min-w-0 flex-1 items-center justify-center">
      <div
        className="relative flex w-full select-none items-center justify-center bg-black"
        style={{
          maxWidth: `calc(70vh * ${aspectRatio})`,
          maxHeight: "70vh",
          aspectRatio: `${canvasW} / ${CANVAS_BASE_HEIGHT}`,
        }}
      >
        {/* Paused unmirrored MP4 video rendered directly behind the interactive skeleton */}
        {/* biome-ignore lint/a11y/useMediaCaption: Local green-screen MP4 video frame for Key Pose editing */}
        <video
          ref={videoRef}
          src={videoUrl}
          playsInline
          preload="auto"
          className="block size-full object-contain"
        />

        <canvas
          ref={canvasRef}
          width={canvasW}
          height={CANVAS_BASE_HEIGHT}
          className={cn("absolute inset-0 size-full touch-none", cursorClass)}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          onPointerLeave={handlePointerLeave}
        />

        <Label
          htmlFor="video-current-keypose-checkbox"
          className={cn(
            "absolute top-2.5 right-2.5 z-10 flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1.5 font-medium text-xs shadow-sm backdrop-blur-sm transition-colors",
            isCurrentFrameKeyPose
              ? "border-primary/70 bg-black/80 text-white"
              : "border-white/15 bg-black/70 text-white/90 hover:bg-black/85",
            duration <= 0 && "pointer-events-none opacity-50",
          )}
        >
          <Checkbox
            id="video-current-keypose-checkbox"
            checked={isCurrentFrameKeyPose}
            disabled={duration <= 0}
            onCheckedChange={(checked) => {
              onToggleCurrentFrameKeyPose(Boolean(checked));
            }}
            className="border-white/40 bg-transparent data-checked:border-primary"
            aria-label="Select current frame as Key Pose"
          />
          <span>Key Pose</span>
        </Label>

        {isDetectingSelected && (
          <div className="pointer-events-none absolute top-2.5 left-2.5 flex items-center gap-1.5 rounded-md bg-black/75 px-2.5 py-1 font-medium text-white text-xs">
            <Loader2 className="size-3.5 animate-spin text-primary" />
            Detecting pose...
          </div>
        )}

        {!isDetectingSelected &&
          isSyncedToSelectedPose &&
          selectedPose.keypoints === null && (
            <div className="pointer-events-none absolute bottom-2.5 left-1/2 -translate-x-1/2 rounded-md bg-black/75 px-3 py-1 text-center text-white text-xs">
              No pose detected — pick a joint to place manually
            </div>
          )}

        {!isPlaying && !isCurrentFrameKeyPose && (
          <div className="pointer-events-none absolute bottom-2.5 left-1/2 -translate-x-1/2 rounded-md bg-black/70 px-3 py-1 text-center text-white/90 text-xs">
            Select &ldquo;Key Pose&rdquo; to mark this frame
          </div>
        )}
      </div>
    </div>
  );
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}
