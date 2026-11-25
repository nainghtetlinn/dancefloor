import type { Keypoints } from "@/stores/useMoveNetStore";

export interface NormalizedCoords {
  canvasX: number;
  canvasY: number;
  normX: number;
  normY: number;
}

export function projectPoint(
  normX: number,
  normY: number,
  width: number,
  height: number,
  mirror = false,
): [pxX: number, pxY: number] {
  const x = (mirror ? 1 - normX : normX) * width;
  const y = normY * height;
  return [x, y];
}

export function toNormalizedCoords(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  canvasWidth: number,
  canvasHeight: number,
  mirror = false,
): NormalizedCoords {
  const localX = clientX - rect.left;
  const localY = clientY - rect.top;

  const scaleX = canvasWidth / rect.width;
  const scaleY = canvasHeight / rect.height;

  const canvasX = localX * scaleX;
  const canvasY = localY * scaleY;

  const normXRaw = mirror ? 1 - canvasX / canvasWidth : canvasX / canvasWidth;
  const normYRaw = canvasY / canvasHeight;

  return {
    canvasX,
    canvasY,
    normX: Math.max(0, Math.min(1, normXRaw)),
    normY: Math.max(0, Math.min(1, normYRaw)),
  };
}

export interface HitTestOptions {
  width: number;
  height: number;
  threshold: number;
  mirror: boolean;
  hitRadius?: number;
  activeIndex?: number | null;
}

export function hitTestKeypoint(
  canvasX: number,
  canvasY: number,
  keypoints: Keypoints,
  options: HitTestOptions,
): number | null {
  const {
    width,
    height,
    threshold,
    mirror,
    hitRadius = 14,
    activeIndex = null,
  } = options;

  let closestIdx: number | null = null;
  let closestDist = hitRadius;

  for (let i = 0; i < keypoints.length; i++) {
    const [y, x, score] = keypoints[i] ?? [0, 0, 0];
    if (score < threshold && i !== activeIndex) continue;

    const [px, py] = projectPoint(x, y, width, height, mirror);
    const dist = Math.hypot(canvasX - px, canvasY - py);

    if (dist <= closestDist) {
      closestDist = dist;
      closestIdx = i;
    }
  }

  return closestIdx;
}
