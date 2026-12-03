import { drawPose } from "@/hooks/use-draw";
import {
  type ChoreographyExport,
  interpolateFrameAtTime,
} from "@/lib/choreography";

const POSE_THRESHOLD = 0.5;

/**
 * Clears the `4:3` Main Stage canvas and draws only the interpolated
 * choreographed skeleton at `time`.
 */
export function renderPlayStageFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  choreography: ChoreographyExport | null,
  time: number,
  mirror: boolean,
): void {
  if (width <= 0 || height <= 0) return;

  ctx.clearRect(0, 0, width, height);

  if (!choreography || choreography.frames.length === 0) {
    return;
  }

  const virtualKeypoints = interpolateFrameAtTime(
    choreography.frames,
    time,
    POSE_THRESHOLD,
  );
  if (!virtualKeypoints) {
    return;
  }

  drawPose(ctx, virtualKeypoints, width, height, {
    threshold: POSE_THRESHOLD,
    mirror,
    point: { size: 10, color: "#ffffff", fillColor: "#d946ef" },
    segment: { width: 3.5, color: "#f8fafc" },
  });
}
