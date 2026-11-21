"use client";

import { useEffect, useRef, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { useAudioStore } from "../lib/useAudioStore";
import { useRecordingStore } from "../lib/useRecordingStore";

export const AudioWaveform = () => {
  const audio = useAudioStore((s) => s.audio);
  const setupWavesurfer = useAudioStore((s) => s.setupWavesurfer);
  const destroyWavesurfer = useAudioStore((s) => s.destroyWavesurfer);
  const ws = useAudioStore((s) => s.ws);
  const regions = useAudioStore((s) => s.regions);

  const status = useRecordingStore((s) => s.status);
  const selectedTakeId = useRecordingStore((s) => s.selectedTakeId);
  const takes = useRecordingStore((s) => s.takes);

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

  // Synchronize key pose regions with WaveSurfer:
  // - Only displays regions of the selected take's key poses.
  // - If nothing is selected, nothing is shown on WaveSurfer.
  // - When returning to recorder (selectedTakeId === null), regions are cleared but data is kept.
  const selectedTake = takes.find((t) => t.id === selectedTakeId);
  const keyPoses = selectedTake?.keyPoses;

  useEffect(() => {
    if (!regions) return;

    regions.clearRegions();

    if (!selectedTakeId || !keyPoses || keyPoses.length === 0) {
      return;
    }

    const duration = ws?.getDuration() || 0;

    keyPoses.forEach((pose, idx) => {
      const regionDuration = 0.12;
      const start = pose.audioTimestamp;
      const end = Math.min(
        duration > 0 ? duration : start + regionDuration,
        start + regionDuration,
      );

      const label = document.createElement("div");
      label.className =
        "px-1 py-0.5 text-[9px] font-mono font-bold text-white bg-primary/90 rounded-b shadow-sm select-none pointer-events-none";
      label.textContent = `P${idx + 1}`;

      const reg = regions.addRegion({
        id: `key-pose-${pose.frameIndex}`,
        start,
        end,
        drag: false,
        resize: false,
        color: "rgba(217, 70, 239, 0.35)",
        content: label,
      });

      if (reg.element) {
        reg.element.style.borderLeft = "2px solid oklch(0.65 0.24 325)";
        reg.element.style.cursor = "pointer";
      }
    });

    const handleRegionClick = (reg: { start: number }, e: MouseEvent) => {
      e.stopPropagation();
      ws?.setTime(reg.start);
    };

    const unsubClick = regions.on("region-clicked", handleRegionClick);

    return () => {
      unsubClick();
      regions.clearRegions();
    };
  }, [regions, ws, selectedTakeId, keyPoses]);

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
