"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Keypoints } from "@/stores/useMoveNetStore";
import type { RecordedFrame } from "../../lib/useRecordingStore";
import { TakePlaybackEngine } from "./take-playback-engine";

interface UseTakePlaybackOptions {
  frames: readonly RecordedFrame[];
  threshold: number;
  onFrameChange: (index: number) => void;
}

export function useTakePlayback({
  frames,
  threshold,
  onFrameChange,
}: UseTakePlaybackOptions) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [frameIndex, setFrameIndex] = useState(0);
  const [interpolatedKeypoints, setInterpolatedKeypoints] =
    useState<Keypoints | null>(null);

  const onFrameChangeRef = useRef(onFrameChange);
  useEffect(() => {
    onFrameChangeRef.current = onFrameChange;
  }, [onFrameChange]);

  const engineRef = useRef<TakePlaybackEngine | null>(null);

  useEffect(() => {
    const engine = new TakePlaybackEngine({ frames, threshold });
    engineRef.current = engine;

    const unsub = engine.subscribe((state) => {
      setIsPlaying(state.isPlaying);
      setFrameIndex(state.frameIndex);
      setInterpolatedKeypoints(state.interpolatedKeypoints);
      onFrameChangeRef.current(state.frameIndex);
    });

    return () => {
      unsub();
      engine.destroy();
      engineRef.current = null;
    };
  }, [frames, threshold]);

  const startPlayback = useCallback((currentFrameIndex: number) => {
    engineRef.current?.startPlayback(currentFrameIndex);
  }, []);

  const stopPlayback = useCallback(() => {
    engineRef.current?.stopPlayback();
  }, []);

  return {
    isPlaying,
    frameIndex,
    interpolatedKeypoints,
    startPlayback,
    stopPlayback,
  };
}
