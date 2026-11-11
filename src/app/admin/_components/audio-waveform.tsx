"use client";

import { useEffect, useRef, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { useStudioStore } from "../lib/useStudioStore";

export const AudioWaveform = () => {
  const audio = useStudioStore((state) => state.audio);
  const setupWavesurfer = useStudioStore((state) => state.setupWavesurfer);
  const destroyWavesurfer = useStudioStore((state) => state.destroyWavesurfer);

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
      <div ref={containerRef} className="w-full" />
      {isLoading && (
        <Skeleton className="absolute inset-0 z-10 h-full w-full rounded" />
      )}
    </div>
  );
};
