"use client";

import { useCallback, useEffect, useRef } from "react";
import { PoseCanvas } from "@/components/pose-canvas";
import useAnimationFrame from "@/hooks/use-animation-frame";
import { useDraw } from "@/hooks/use-draw";
import { useWebcam } from "@/hooks/use-webcam";
import { useMoveNetStore } from "@/stores/useMoveNetStore";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { useAudioStore } from "../lib/useAudioStore";
import { useRecordingStore } from "../lib/useRecordingStore";
import { RecordButton } from "./record-button";
import { RecorderToolbar } from "./recorder-toolbar";

interface Props {
  width?: number;
  height?: number;
}

const FPS_INTERVAL = 1000 / 30;

export const Recorder = ({ width = 640, height = 480 }: Props) => {
  const cameraDeviceId = useSettingsStore((s) => s.cameraDeviceId);
  const mirrorCamera = useSettingsStore((s) => s.mirrorCamera);
  const moveNetModel = useSettingsStore((s) => s.moveNetModel);
  const threshold = useSettingsStore((s) => s.threshold);

  const isModelLoading = useMoveNetStore((s) => s.isLoading);
  const isModelReady = useMoveNetStore((s) => s.isReady);
  const loadModel = useMoveNetStore((s) => s.loadModel);
  const detectFrame = useMoveNetStore((s) => s.detectFrame);

  const currentTime = useAudioStore((s) => s.currentTime);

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
  const isRecordingRef = useRef(false);
  const currentTimeRef = useRef(currentTime);
  useEffect(() => {
    currentTimeRef.current = currentTime;
  }, [currentTime]);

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

        if (isRecordingRef.current) {
          pushFrame({
            audioTimestamp: currentTimeRef.current,
            keypoints,
          });
        }
      }
    } finally {
      isDetectingRef.current = false;
    }
  });

  const startDetection = useCallback(() => {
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

  const handleRecordingStart = () => {
    isRecordingRef.current = true;
  };

  const handleRecordingStop = () => {
    isRecordingRef.current = false;
  };

  const handleEnsureCamera = async (): Promise<boolean> => {
    try {
      const tasks: Promise<unknown>[] = [];

      if (!isWebcamEnable) {
        tasks.push(enableWebcam(cameraDeviceId ?? undefined));
      }
      if (!isModelReady) {
        tasks.push(loadModel(moveNetModel ?? "lightning"));
      }

      await Promise.all(tasks);

      // Verify the video stream actually attached and model is ready
      const video = videoRef.current;
      const hasActiveStream = Boolean(video?.srcObject);
      const modelLoaded = useMoveNetStore.getState().isReady;

      return hasActiveStream && modelLoaded;
    } catch {
      return false;
    }
  };

  const handleToggleWebcam = (enabled: boolean) => {
    if (enabled) {
      enableWebcam(cameraDeviceId ?? undefined);
    } else {
      disableWebcam();
    }
  };

  useEffect(() => {
    return () => {
      stopDetection();
      disableWebcam();
    };
  }, [stopDetection, disableWebcam]);

  useEffect(() => {
    if (isWebcamEnable) {
      startDetection();
    } else {
      stopDetection();
    }
  }, [isWebcamEnable, startDetection, stopDetection]);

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
          <p className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/60">
            Camera is off
          </p>
        )}
        {isWebcamError && (
          <p className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/60">
            Failed to access webcam. Please check your permissions.
          </p>
        )}
        {isModelLoading && (
          <p className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/60">
            Loading model ...
          </p>
        )}
      </div>

      <div className="flex items-center justify-center py-2">
        <RecordButton
          onRecordingStart={handleRecordingStart}
          onRecordingStop={handleRecordingStop}
          onEnsureCamera={handleEnsureCamera}
        />
      </div>
    </div>
  );
};
