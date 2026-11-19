"use client";

import { useEffect, useRef, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { useAudioStore } from "../lib/useAudioStore";
import { useRecordingStore } from "../lib/useRecordingStore";

export const AudioWaveform = () => {
  const audio = useAudioStore((s) => s.audio);
  const setupWavesurfer = useAudioStore((s) => s.setupWavesurfer);
  const destroyWavesurfer = useAudioStore((s) => s.destroyWavesurfer);
  const status = useRecordingStore((s) => s.status);

  const containerRef = useRef<HTMLDivElement>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!containerRef.current || !audio) return;

    setIsLoading(true);

    setupWavesurfer(containerRef.current, () => {
      setIsLoading(false);
    });

    return () => {
      destroyWavesurfer();
    };
  }, [audio, setupWavesurfer, destroyWavesurfer]);

  return (
    <div className="relative min-h-[120px] w-full">
      {status !== "idle" && <div className="absolute inset-0 z-10" />}
      <div ref={containerRef} className="w-full" />
      {isLoading && (
        <Skeleton className="absolute inset-0 z-10 h-full w-full rounded" />
      )}
    </div>
  );
};
