"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Keypoints } from "@/stores/useMoveNetStore";
import type { TimelineTransport } from "../../lib/timeline-transport";
import type { RecordedFrame } from "../../lib/useRecordingStore";
import { TakePlaybackEngine } from "./take-playback-engine";

interface UseTakePlaybackOptions {
  frames: readonly RecordedFrame[];
  threshold: number;
  onFrameChange: (index: number) => void;
  transport?: TimelineTransport | null;
}

export function useTakePlayback({
  frames,
  threshold,
  onFrameChange,
  transport,
}: UseTakePlaybackOptions) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [interpolatedKeypoints, setInterpolatedKeypoints] =
    useState<Keypoints | null>(null);

  const onFrameChangeRef = useRef(onFrameChange);
  useEffect(() => {
    onFrameChangeRef.current = onFrameChange;
  }, [onFrameChange]);

  const engineRef = useRef<TakePlaybackEngine | null>(null);

  useEffect(() => {
    if (!transport) return;
    const engine = new TakePlaybackEngine({ transport, frames, threshold });
    engineRef.current = engine;

    const unsub = engine.subscribe((state) => {
      setIsPlaying(state.isPlaying);
      setInterpolatedKeypoints(state.interpolatedKeypoints);
      onFrameChangeRef.current(state.frameIndex);
    });

    return () => {
      unsub();
      engine.destroy();
      engineRef.current = null;
    };
  }, [transport, frames, threshold]);

  const startPlayback = useCallback((currentFrameIndex: number) => {
    engineRef.current?.startPlayback(currentFrameIndex);
  }, []);

  const stopPlayback = useCallback(() => {
    engineRef.current?.stopPlayback();
  }, []);

  return { isPlaying, interpolatedKeypoints, startPlayback, stopPlayback };
}
