import { useCallback, useEffect, useRef, useState } from "react";
import type { Keypoints } from "@/stores/useMoveNetStore";
import { useAudioStore } from "../../lib/useAudioStore";
import type { RecordedFrame } from "../../lib/useRecordingStore";

function interpolateKeypoints(
  a: Keypoints,
  b: Keypoints,
  t: number,
  threshold: number,
): Keypoints {
  const clampedT = Math.max(0, Math.min(1, t));
  return a.map(([ay, ax, aScore], i) => {
    const [by, bx, bScore] = b[i];
    // Only interpolate if both keyframes have a valid detection
    if (aScore >= threshold && bScore >= threshold) {
      return [
        ay + (by - ay) * clampedT,
        ax + (bx - ax) * clampedT,
        Math.min(aScore, bScore),
      ] as [number, number, number];
    }
    return clampedT < 0.5
      ? ([ay, ax, aScore] as [number, number, number])
      : ([by, bx, bScore] as [number, number, number]);
  }) as Keypoints;
}

interface UseTakePlaybackOptions {
  frames: RecordedFrame[];
  threshold: number;
  onFrameChange: (index: number) => void;
}

export function useTakePlayback({
  frames,
  threshold,
  onFrameChange,
}: UseTakePlaybackOptions) {
  const ws = useAudioStore((s) => s.ws);
  const play = useAudioStore((s) => s.play);
  const pause = useAudioStore((s) => s.pause);

  const [isPlaying, setIsPlaying] = useState(false);
  const [interpolatedKeypoints, setInterpolatedKeypoints] =
    useState<Keypoints | null>(null);

  const rafRef = useRef<number | null>(null);
  const isPlayingRef = useRef(false);
  const lastIndexRef = useRef<number>(-1);
  const onFrameChangeRef = useRef(onFrameChange);

  useEffect(() => {
    onFrameChangeRef.current = onFrameChange;
  }, [onFrameChange]);

  const stopPlayback = useCallback(() => {
    isPlayingRef.current = false;
    setIsPlaying(false);
    setInterpolatedKeypoints(null);
    lastIndexRef.current = -1;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    pause();
  }, [pause]);

  const startPlayback = useCallback(
    (currentFrameIndex: number) => {
      if (!ws || frames.length === 0) return;

      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }

      const isAtEnd = currentFrameIndex >= frames.length - 1;
      const startIndex = isAtEnd ? 0 : currentFrameIndex;

      if (isAtEnd) {
        onFrameChangeRef.current(0);
      }

      const startTs =
        frames[startIndex]?.audioTimestamp ?? frames[0].audioTimestamp;
      const endTs = frames[frames.length - 1].audioTimestamp;

      ws.setTime(startTs);
      play();
      isPlayingRef.current = true;
      setIsPlaying(true);

      let hasSeeked = false;

      const tick = () => {
        if (!isPlayingRef.current) return;

        const current = ws.getCurrentTime();

        if (!hasSeeked) {
          if (Math.abs(current - startTs) < 0.25 || current < endTs) {
            hasSeeked = true;
          } else {
            rafRef.current = requestAnimationFrame(tick);
            return;
          }
        }

        if (current >= endTs) {
          onFrameChangeRef.current(frames.length - 1);
          stopPlayback();
          return;
        }

        // Find the surrounding keyframe interval [idx, idx + 1]
        let idx = 0;
        while (
          idx < frames.length - 2 &&
          frames[idx + 1].audioTimestamp <= current
        ) {
          idx++;
        }

        // Only update React frameIndex state when crossing a keyframe boundary
        if (idx !== lastIndexRef.current) {
          lastIndexRef.current = idx;
          onFrameChangeRef.current(idx);
        }

        const f0 = frames[idx];
        const f1 = frames[idx + 1];
        if (f0 && f1) {
          const span = f1.audioTimestamp - f0.audioTimestamp;
          const t = span > 0 ? (current - f0.audioTimestamp) / span : 0;
          setInterpolatedKeypoints(
            interpolateKeypoints(f0.keypoints, f1.keypoints, t, threshold),
          );
        } else if (f0) {
          setInterpolatedKeypoints(f0.keypoints);
        }

        rafRef.current = requestAnimationFrame(tick);
      };

      rafRef.current = requestAnimationFrame(tick);
    },
    [ws, frames, threshold, play, stopPlayback],
  );

  useEffect(() => {
    if (!ws) return;
    const handleFinish = () => {
      if (isPlayingRef.current) {
        onFrameChangeRef.current(Math.max(0, frames.length - 1));
        stopPlayback();
      }
    };
    ws.on("finish", handleFinish);
    return () => {
      ws.un("finish", handleFinish);
    };
  }, [ws, frames.length, stopPlayback]);

  useEffect(() => {
    return () => {
      isPlayingRef.current = false;
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  return { isPlaying, interpolatedKeypoints, startPlayback, stopPlayback };
}
