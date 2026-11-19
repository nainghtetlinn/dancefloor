"use client";

import { Circle, Square } from "lucide-react";
import { useCallback, useEffect, useRef } from "react";
import { PoseCanvas } from "@/components/pose-canvas";
import { Button } from "@/components/ui/button";
import useAnimationFrame from "@/hooks/use-animation-frame";
import { useDraw } from "@/hooks/use-draw";
import { useWebcam } from "@/hooks/use-webcam";
import { useMoveNetStore } from "@/stores/useMoveNetStore";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { useAudioStore } from "../../lib/useAudioStore";
import { useRecordingStore } from "../../lib/useRecordingStore";
import { RecorderToolbar } from "./recorder-toolbar";

interface Props {
  width?: number;
  height?: number;
}

const FPS_INTERVAL = 1000 / 30;

export const Recorder = ({ width = 640, height = 480 }: Props) => {
  const cameraDeviceId = useSettingsStore((s) => s.cameraDeviceId);
  const mirrorCamera = useSettingsStore((s) => s.mirrorCamera);
  const threshold = useSettingsStore((s) => s.threshold);

  const isModelLoading = useMoveNetStore((s) => s.isLoading);
  const isModelReady = useMoveNetStore((s) => s.isReady);
  const detectFrame = useMoveNetStore((s) => s.detectFrame);

  const ws = useAudioStore((s) => s.ws);

  const status = useRecordingStore((s) => s.status);
  const countdown = useRecordingStore((s) => s.countdown);
  const pushFrame = useRecordingStore((s) => s.pushFrame);

  const {
    videoRef,
    isEnable: isWebcamEnable,
    isError: isWebcamError,
    enable: enableWebcam,
    disable: disableWebcam,
    changeDevice,
  } = useWebcam(width, height);

  const { canvasRef, draw, clean } = useDraw(width, height, {
    mirror: mirrorCamera,
    threshold,
  });

  const elapsedRef = useRef(0); // frame-rate limiter
  const lastVideoTimeRef = useRef(-1); // to ensure detectFrame only runs when a new video frame is actually available
  const isRunningRef = useRef(false); // avoids stale closures inside the animation loop, and acts as an async cancellation flag for in-flight detections.
  const isDetectingRef = useRef(false); // to prevent overlapping asynchronous detectFrame calls

  const { start, stop } = useAnimationFrame(async (deltaTime) => {
    if (!isRunningRef.current) return;

    elapsedRef.current += deltaTime;
    if (elapsedRef.current < FPS_INTERVAL) return;
    elapsedRef.current %= FPS_INTERVAL;

    const video = videoRef.current;
    if (
      !video ||
      video.readyState < 2 ||
      isDetectingRef.current ||
      video.currentTime === lastVideoTimeRef.current
    ) {
      return;
    }

    isDetectingRef.current = true;
    lastVideoTimeRef.current = video.currentTime;

    try {
      const keypoints = await detectFrame(video);

      if (!isRunningRef.current) {
        clean();
        return;
      }

      if (keypoints) {
        draw(keypoints);

        if (useRecordingStore.getState().status === "recording") {
          pushFrame({
            audioTimestamp: useAudioStore.getState().currentTime,
            keypoints,
          });
        }
      }
    } finally {
      isDetectingRef.current = false;
    }
  });

  const startDetection = useCallback(async () => {
    if (!useMoveNetStore.getState().isReady) return;
    if (isRunningRef.current) return;
    isRunningRef.current = true;
    elapsedRef.current = 0;
    lastVideoTimeRef.current = -1;
    start();
  }, [start]);

  const stopDetection = useCallback(() => {
    isRunningRef.current = false;
    stop();
    clean();
  }, [stop, clean]);

  const startRecording = useCallback(async () => {
    if (!isWebcamEnable) {
      await enableWebcam(cameraDeviceId ?? undefined);
    }

    await startDetection();

    const { play, pause, restart } = useAudioStore.getState();

    pause();
    restart();

    const { startCountdown, tickCountdown } = useRecordingStore.getState();

    startCountdown();

    while (useRecordingStore.getState().countdown > 0) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      if (useRecordingStore.getState().status === "idle") return;
      tickCountdown();
    }

    if (useRecordingStore.getState().status === "idle") return;

    pause();
    restart();
    play();
  }, [isWebcamEnable, cameraDeviceId, enableWebcam, startDetection]);

  const stopRecording = useCallback(() => {
    useAudioStore.getState().pause();
    useRecordingStore.getState().stopRecording();
  }, []);

  const cancelRecording = useCallback(() => {
    useRecordingStore.getState().cancelRecording();
  }, []);

  const handleToggleWebcam = (enabled: boolean) => {
    if (enabled) {
      enableWebcam(cameraDeviceId ?? undefined);
    } else {
      disableWebcam();
    }
  };

  useEffect(() => {
    if (isWebcamEnable && isModelReady) {
      startDetection();
    } else {
      stopDetection();
    }
  }, [isWebcamEnable, isModelReady, startDetection, stopDetection]);

  useEffect(() => {
    if (!ws) return;

    ws.on("finish", stopRecording);

    return () => {
      ws.un("finish", stopRecording);
    };
  }, [ws, stopRecording]);

  useEffect(() => {
    return () => {
      stopDetection();
      disableWebcam();
    };
  }, [stopDetection, disableWebcam]);

  return (
    <div>
      <RecorderToolbar
        isWebcamEnable={isWebcamEnable}
        onToggleWebcam={handleToggleWebcam}
        onChangeDevice={changeDevice}
      />

      {/* Video container */}
      <div className="relative">
        <PoseCanvas videoRef={videoRef} canvasRef={canvasRef} />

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
    </div>
  );
};
