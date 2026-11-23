"use client";

import { Circle, Square } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useMoveNetStore } from "@/stores/useMoveNetStore";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { useWebcamStore } from "@/stores/useWebcamStore";
import { useRecorder } from "../../hooks/use-recorder";
import { audioTransport, useAudioStore } from "../../lib/useAudioStore";
import { useRecordingStore } from "../../lib/useRecordingStore";
import { ChoreographyList } from "./choreography-list";
import { Controls } from "./controls";
import { Screen } from "./screen";

export const Recorder = ({
  width = 640,
  height = 480,
}: {
  width?: number;
  height?: number;
}) => {
  const moveNetModel = useSettingsStore((s) => s.moveNetModel);

  const isWebcamEnable = useWebcamStore((s) => s.isEnabled);
  const webcamError = useWebcamStore((s) => s.error);

  const isModelLoading = useMoveNetStore((s) => s.isLoading);
  const isModelReady = useMoveNetStore((s) => s.isReady);
  const duration = useAudioStore((s) => s.duration);

  const status = useRecordingStore((s) => s.status);
  const countdown = useRecordingStore((s) => s.countdown);

  const {
    videoRef,
    canvasRef,
    startRecording,
    stopRecording,
    cancelRecording,
  } = useRecorder({ width, height });

  useEffect(() => {
    return audioTransport.onFinish(stopRecording);
  }, [stopRecording]);

  useEffect(() => {
    useMoveNetStore.getState().loadModel(moveNetModel ?? "lightning");
  }, [moveNetModel]);

  const isRecording = status !== "idle";

  return (
    <div
      className={cn("flex flex-col gap-2 lg:flex-row", isRecording && "h-full")}
    >
      <aside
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
            {!isModelLoading && !isWebcamEnable && !webcamError && (
              <p className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/60 text-white">
                Camera is off
              </p>
            )}
            {webcamError && (
              <p className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/60 text-white">
                {webcamError}
              </p>
            )}
            {isModelLoading && (
              <p className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/60 text-white">
                Loading model ...
              </p>
            )}
          </div>
        </Screen>

        {!isRecording && <Controls />}

        <div className="mt-4 flex justify-center">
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
        </div>
      </aside>

      {!isRecording && (
        <aside className="lg:flex-1">
          <ChoreographyList />
        </aside>
      )}
    </div>
  );
};
