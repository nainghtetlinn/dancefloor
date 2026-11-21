"use client";

import { useCallback, useEffect, useRef } from "react";
import useAnimationFrame from "@/hooks/use-animation-frame";
import { useDraw } from "@/hooks/use-draw";
import { useWebcam } from "@/hooks/use-webcam";
import { useMoveNetStore } from "@/stores/useMoveNetStore";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { useAudioStore } from "../lib/useAudioStore";
import { useRecordingStore } from "../lib/useRecordingStore";

const FPS_INTERVAL = 1000 / 30;

export const useRecorder = ({
  width = 640,
  height = 480,
}: {
  width: number;
  height: number;
}) => {
  const cameraDeviceId = useSettingsStore((s) => s.cameraDeviceId);
  const mirrorCamera = useSettingsStore((s) => s.mirrorCamera);
  const threshold = useSettingsStore((s) => s.threshold);

  const isModelReady = useMoveNetStore((s) => s.isReady);
  const detectFrame = useMoveNetStore((s) => s.detectFrame);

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

  useEffect(() => {
    if (isWebcamEnable && isModelReady) {
      startDetection();
    } else {
      stopDetection();
    }
  }, [isWebcamEnable, isModelReady, startDetection, stopDetection]);

  useEffect(() => {
    return () => {
      stopDetection();
      disableWebcam();
    };
  }, [stopDetection, disableWebcam]);

  return {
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
  };
};
