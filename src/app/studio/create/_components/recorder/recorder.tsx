"use client";

import { ChevronRight, Circle, Square } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useMoveNetStore } from "@/stores/useMoveNetStore";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { useWebcamStore } from "@/stores/useWebcamStore";
import { useRecorder } from "../../_hooks/use-recorder";
import { useAudioStore } from "../../_lib/useAudioStore";
import { useRecordingStore } from "../../_lib/useRecordingStore";
import { Controls } from "./controls";
import { PlaybackBar } from "./playback-bar";
import { Screen } from "./screen";

export const Recorder = ({
  width = 640,
  height = 480,
}: {
  width?: number;
  height?: number;
}) => {
  const moveNetModel = useSettingsStore((s) => s.moveNetModel);

  const isModelLoading = useMoveNetStore((s) => s.isLoading);
  const isModelReady = useMoveNetStore((s) => s.isReady);

  const duration = useAudioStore((s) => s.duration);

  const status = useRecordingStore((s) => s.status);
  const trashedTake = useRecordingStore((s) => s.trash);
  const recoverTake = useRecordingStore((s) => s.recoverTake);

  const {
    videoRef,
    canvasRef,
    startRecording,
    stopRecording,
    cancelRecording,
  } = useRecorder({ width, height });

  useEffect(() => {
    useMoveNetStore.getState().loadModel(moveNetModel ?? "lightning");
  }, [moveNetModel]);

  const isRecording = status !== "idle";

  return (
    <div className={cn("flex flex-col gap-2", isRecording && "h-full")}>
      {!isRecording && <PlaybackBar />}

      <main
        className={cn(
          "flex flex-col items-center",
          isRecording && "@container-size flex-1",
        )}
      >
        <Screen
          videoRef={videoRef}
          canvasRef={canvasRef}
          width={width}
          height={height}
        >
          <Overlays />
        </Screen>

        {!isRecording && <Controls />}

        <div className="mt-4 flex justify-center gap-2">
          {status === "countdown" ? (
            <Button size="lg" variant="outline" onClick={cancelRecording}>
              Cancel
            </Button>
          ) : status === "recording" ? (
            <Button size="lg" variant="destructive" onClick={stopRecording}>
              <Square data-icon="inline-start" />
              Stop Recording
            </Button>
          ) : (
            <Button
              disabled={
                duration === 0 ||
                isModelLoading ||
                !isModelReady ||
                status !== "idle"
              }
              size="lg"
              variant="outline"
              onClick={startRecording}
            >
              <Circle
                data-icon="inline-start"
                className="fill-destructive text-destructive"
              />
              Record
            </Button>
          )}
          {trashedTake && (
            <Button
              variant={"secondary"}
              size={"icon-lg"}
              onClick={() => recoverTake()}
            >
              <ChevronRight />
            </Button>
          )}
        </div>
      </main>
    </div>
  );
};

function Overlays() {
  const isWebcamEnable = useWebcamStore((s) => s.isEnabled);
  const webcamError = useWebcamStore((s) => s.error);

  const isModelLoading = useMoveNetStore((s) => s.isLoading);

  const status = useRecordingStore((s) => s.status);
  const countdown = useRecordingStore((s) => s.countdown);

  return (
    <div className="pointer-events-none absolute inset-0 z-20">
      {/* Countdown overlay */}
      {status === "countdown" && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/50">
          <span
            key={countdown}
            className="font-bold text-8xl text-white"
            style={{
              animation: "countdown-pulse 0.9s ease-out forwards",
            }}
          >
            {countdown}
          </span>
        </div>
      )}
      {/* Recording indicator */}
      {status === "recording" && (
        <div className="pointer-events-none absolute top-3 right-3 z-20 flex items-center gap-1.5 rounded-full bg-black/60 px-3 py-1">
          <span className="size-2 animate-pulse rounded-full bg-destructive" />
          <span className="font-mono text-white text-xs">REC</span>
        </div>
      )}
      {isModelLoading && (
        <p className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/60 text-white">
          Loading model ...
        </p>
      )}
      {webcamError && (
        <p className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/60 text-white">
          {webcamError}
        </p>
      )}
      {!isModelLoading && !webcamError && !isWebcamEnable && (
        <p className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/60 text-white">
          Camera is off
        </p>
      )}
    </div>
  );
}
