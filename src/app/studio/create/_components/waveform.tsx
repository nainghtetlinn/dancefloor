import { useEffect, useRef, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { useAudioStore } from "../_lib/useAudioStore";
import { useRecordingStore } from "../_lib/useRecordingStore";

export const Waveform = () => {
  const audio = useAudioStore((s) => s.audio);

  const regions = useAudioStore((s) => s.regions);

  const status = useRecordingStore((s) => s.status);
  const keyPoses = useRecordingStore((s) => s.take?.keyPoses);

  const containerRef = useRef<HTMLDivElement>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!containerRef.current || !audio) return;

    setIsLoading(true);

    useAudioStore.getState().setupWavesurfer(containerRef.current, () => {
      setIsLoading(false);
    });

    return () => {
      useAudioStore.getState().destroyWavesurfer();
    };
  }, [audio]);

  useEffect(() => {
    if (!regions) return;

    regions.clearRegions();

    if (!keyPoses || keyPoses.length === 0) {
      return;
    }

    keyPoses.forEach((pose) => {
      regions.addRegion({
        id: `key-pose-${pose.frameIndex}`,
        start: pose.audioTimestamp,
        drag: false,
        resize: false,
        color: "rgb(217, 70, 239)",
      });
    });

    return () => {
      regions.clearRegions();
    };
  }, [regions, keyPoses]);

  return (
    <div className="relative min-h-[100px] w-full">
      {status !== "idle" && <div className="absolute inset-0 z-10" />}
      <div ref={containerRef} className="w-full" />
      {isLoading && (
        <Skeleton className="absolute inset-0 z-10 h-full w-full rounded" />
      )}
    </div>
  );
};
