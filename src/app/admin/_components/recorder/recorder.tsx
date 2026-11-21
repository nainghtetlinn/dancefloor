"use client";

import { Circle, Square } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useMoveNetStore } from "@/stores/useMoveNetStore";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { useRecorder } from "../../hooks/use-recorder";
import { useAudioStore } from "../../lib/useAudioStore";
import { useRecordingStore } from "../../lib/useRecordingStore";
import { ChoreographyStrip } from "./choreography-strip";
import { PlaybackBar } from "./playback-bar";
import { RecorderToolbar } from "./recorder-toolbar";

interface Props {
  width?: number;
  height?: number;
}

export const Recorder = ({ width = 640, height = 480 }: Props) => {
  const cameraDeviceId = useSettingsStore((s) => s.cameraDeviceId);
  const mirrorCamera = useSettingsStore((s) => s.mirrorCamera);

  const isModelLoading = useMoveNetStore((s) => s.isLoading);
  const isModelReady = useMoveNetStore((s) => s.isReady);

  const ws = useAudioStore((s) => s.ws);

  const status = useRecordingStore((s) => s.status);
  const countdown = useRecordingStore((s) => s.countdown);

  const {
    videoRef,
    canvasRef,
    isWebcamEnable,
    isWebcamError,
    changeDevice,
    enableWebcam,
    disableWebcam,
    startRecording,
    stopRecording,
    cancelRecording,
  } = useRecorder({
    width,
    height,
  });

  const handleToggleWebcam = (enabled: boolean) => {
    if (enabled) {
      enableWebcam(cameraDeviceId ?? undefined);
    } else {
      disableWebcam();
    }
  };

  useEffect(() => {
    if (!ws) return;

    ws.on("finish", stopRecording);

    return () => {
      ws.un("finish", stopRecording);
    };
  }, [ws, stopRecording]);

  const isRecording = status !== "idle";

  return (
    <section className="flex max-h-screen min-h-0 flex-1 flex-col gap-4">
      {!isRecording && <PlaybackBar />}
      <div
        className={cn(
          isRecording
            ? "flex h-full max-h-screen min-h-0 flex-1 flex-col overflow-hidden"
            : "flex gap-4",
        )}
      >
        <aside
          style={isRecording ? { containerType: "size" } : undefined}
          className={cn(
            isRecording ? "flex min-h-0 flex-1 flex-col items-center" : "",
          )}
        >
          {/* Video container*/}
          <div
            style={
              isRecording
                ? {
                    aspectRatio: `${width} / ${height}`,
                    width: `min(100cqw, calc((100cqh) * (${width} / ${height})))`,
                  }
                : { width, height }
            }
            className="relative overflow-hidden bg-black"
          >
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              width={width}
              height={height}
              className="h-full w-full object-cover"
              style={{
                transform: mirrorCamera ? "scaleX(-1)" : "none",
              }}
            />
            <canvas
              ref={canvasRef}
              width={width}
              height={height}
              className="pointer-events-none absolute inset-0 z-10 h-full w-full"
            />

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

            {!isModelLoading && !isWebcamEnable && !isWebcamError && (
              <p className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/60 text-white">
                Camera is off
              </p>
            )}

            {isWebcamError && (
              <p className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/60 text-white">
                Failed to access webcam. Please check your permissions.
              </p>
            )}

            {isModelLoading && (
              <p className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/60 text-white">
                Loading model ...
              </p>
            )}
          </div>

          {!isRecording && (
            <RecorderToolbar
              isWebcamEnable={isWebcamEnable}
              onToggleWebcam={handleToggleWebcam}
              onChangeDevice={changeDevice}
            />
          )}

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
                  !ws || isModelLoading || !isModelReady || status !== "idle"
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
          <aside className="flex-1">
            <ChoreographyStrip />
          </aside>
        )}
      </div>
    </section>
  );
};
