import {
  DEFAULT_POSE_THRESHOLD,
  type PoseJudgment,
} from "@/app/(client)/_lib/pose-comparison";
import { mirrorKeypoints } from "@/lib/skeleton-topology";
import type { Keypoints } from "@/stores/useMoveNetStore";

export const POSE_CAPTURE_COUNTDOWN_SECONDS = 3;

export const POSE_JUDGMENT_STYLES: Record<PoseJudgment, string> = {
  "Perfect!": "border-cyan-400/50 bg-cyan-500/15 text-cyan-300",
  "Nice!": "border-fuchsia-400/50 bg-fuchsia-500/15 text-fuchsia-200",
  "Good!": "border-green-400/50 bg-green-500/15 text-green-300",
  "Okay!": "border-amber-400/50 bg-amber-500/15 text-amber-200",
  "Miss!": "border-rose-400/50 bg-rose-500/15 text-rose-300",
};

/**
 * Converts raw webcam `[y, x, score]` keypoints into canonical screen space at
 * capture time, flipping `x` and swapping Left/Right indices when mirrored so
 * stored keypoints match the captured photo regardless of live mirror state.
 */
export function canonicalizeCapturedKeypoints(
  keypoints: Keypoints,
  mirrorCamera: boolean,
): Keypoints {
  return mirrorCamera
    ? mirrorKeypoints(keypoints)
    : keypoints.map(([y, x, score]) => [y, x, score]);
}

/**
 * Counts how many keypoints have finite coordinates and meet `threshold`.
 */
export function countValidKeypoints(
  keypoints: Keypoints | null,
  threshold = DEFAULT_POSE_THRESHOLD,
): number {
  if (!keypoints) return 0;

  let valid = 0;
  for (const kp of keypoints) {
    if (
      kp &&
      Number.isFinite(kp[0]) &&
      Number.isFinite(kp[1]) &&
      Number.isFinite(kp[2]) &&
      kp[2] >= threshold
    ) {
      valid++;
    }
  }
  return valid;
}

/**
 * Captures the current `<video>` frame as a JPEG data URL, flipping
 * horizontally when `mirrorCamera` is enabled so it matches canonical space.
 */
export function captureVideoFrameDataUrl(
  video: HTMLVideoElement,
  mirrorCamera: boolean,
): string | null {
  if (video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) {
    return null;
  }

  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;

  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.save();
  if (mirrorCamera) {
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  ctx.restore();

  return canvas.toDataURL("image/jpeg", 0.92);
}
