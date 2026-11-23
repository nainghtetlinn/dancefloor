import { drawPose } from "@/hooks/use-draw";
import { KEYPOINT_CONNECTIONS } from "@/lib/skeleton-topology";
import type { Keypoints } from "@/stores/useMoveNetStore";
import { projectPoint } from "./canvas-viewport";
import type { EditorTool } from "./constants";

export interface RenderEditorFrameOptions {
  width: number;
  height: number;
  threshold: number;
  mirror: boolean;
  tool: EditorTool;
  keypoints: Keypoints;
  prevKeypoints?: Keypoints | null;
  showPrevFrame?: boolean;
  activeIndex?: number | null;
  hoveredIndex?: number | null;
  draggingIndex?: number | null;
  cursorNorm?: [normY: number, normX: number] | null;
}

export function renderEditorFrame(
  ctx: CanvasRenderingContext2D,
  options: RenderEditorFrameOptions,
): void {
  const {
    width,
    height,
    threshold,
    mirror,
    tool,
    keypoints,
    prevKeypoints,
    showPrevFrame = false,
    activeIndex = null,
    hoveredIndex = null,
    draggingIndex = null,
    cursorNorm = null,
  } = options;

  // 1. Clear & Background
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#0a0a0a";
  ctx.fillRect(0, 0, width, height);

  // 2. Previous Frame (Onion Skin) + Delta Vectors
  if (showPrevFrame && prevKeypoints) {
    ctx.save();
    ctx.globalAlpha = 0.22;
    drawPose(ctx, prevKeypoints, width, height, {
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
        const [prevPxX, prevPxY] = projectPoint(px, py, width, height, mirror);
        const [currPxX, currPxY] = projectPoint(cx, cy, width, height, mirror);
        ctx.beginPath();
        ctx.moveTo(prevPxX, prevPxY);
        ctx.lineTo(currPxX, currPxY);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // 3. Current Skeleton
  drawPose(ctx, keypoints, width, height, {
    threshold,
    mirror,
    point: { size: 10 },
    segment: { width: 2 },
  });

  // 4. Placement Guides (when actively placing a missing keypoint)
  const isPlacingMissing =
    activeIndex !== null &&
    keypoints[activeIndex] &&
    keypoints[activeIndex][2] < threshold;

  if (isPlacingMissing && cursorNorm) {
    const [cy, cx] = cursorNorm;
    const [targetPxX, targetPxY] = projectPoint(cx, cy, width, height, mirror);

    ctx.save();
    ctx.setLineDash([3, 4]);
    ctx.strokeStyle = "rgba(236, 72, 153, 0.85)"; // Vibrant Primary Pink
    ctx.lineWidth = 1.75;

    const neighbors = KEYPOINT_CONNECTIONS[activeIndex] ?? [];
    for (const nIdx of neighbors) {
      const [ny, nx, nScore] = keypoints[nIdx] ?? [0, 0, 0];
      if (nScore >= threshold) {
        const [nPxx, nPxy] = projectPoint(nx, ny, width, height, mirror);
        ctx.beginPath();
        ctx.moveTo(targetPxX, targetPxY);
        ctx.lineTo(nPxx, nPxy);
        ctx.stroke();
      }
    }

    ctx.fillStyle = "rgba(236, 72, 153, 0.4)";
    ctx.beginPath();
    ctx.arc(targetPxX, targetPxY, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 5. Overlays & Hit-targets
  for (let i = 0; i < keypoints.length; i++) {
    const [y, x, score] = keypoints[i] ?? [0, 0, 0];
    const isVisible = score >= threshold;
    if (!isVisible && i !== activeIndex) continue;

    const [px, py] = projectPoint(x, y, width, height, mirror);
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
}
