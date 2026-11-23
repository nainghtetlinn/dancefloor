import { useEffect, useRef, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { useAudioStore } from "../../lib/useAudioStore";
import { useRecordingStore } from "../../lib/useRecordingStore";

export const Waveform = () => {
  const audio = useAudioStore((s) => s.audio);
  const setupWavesurfer = useAudioStore((s) => s.setupWavesurfer);
  const destroyWavesurfer = useAudioStore((s) => s.destroyWavesurfer);
  const regions = useAudioStore((s) => s.regions);

  const status = useRecordingStore((s) => s.status);
  const selectedTakeId = useRecordingStore((s) => s.selectedTakeId);
  const takes = useRecordingStore((s) => s.takes);
  const selectedTake = takes.find((t) => t.id === selectedTakeId);
  const keyPoses = selectedTake?.keyPoses;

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
        color: "rgba(217, 70, 239)",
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
