"use client";

import { useCallback, useEffect, useRef } from "react";
import useAnimationFrame from "@/hooks/use-animation-frame";
import { useDraw } from "@/hooks/use-draw";
import { useMoveNetStore } from "@/stores/useMoveNetStore";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { useWebcamStore } from "@/stores/useWebcamStore";
import { captureFrameSnapshot } from "../_lib/frame-snapshot";
import { useAudioStore } from "../_lib/useAudioStore";
import { useRecordingStore } from "../_lib/useRecordingStore";

const FPS_INTERVAL = 1000 / 30;

export const useRecorder = ({
  width = 640,
  height = 480,
}: {
  width: number;
  height: number;
}) => {
  const mirrorCamera = useSettingsStore((s) => s.mirrorCamera);
  const threshold = useSettingsStore((s) => s.threshold);

  const isModelReady = useMoveNetStore((s) => s.isReady);
  const detectFrame = useMoveNetStore((s) => s.detectFrame);

  const ws = useAudioStore((s) => s.ws);

  const stream = useWebcamStore((s) => s.stream);
  const isWebcamEnabled = useWebcamStore((s) => s.isEnabled);
  const enableWebcam = useWebcamStore((s) => s.enableWebcam);
  const disableWebcam = useWebcamStore((s) => s.disableWebcam);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const snapshotCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const elapsedRef = useRef(0); // frame-rate limiter
  const lastVideoTimeRef = useRef(-1); // to ensure detectFrame only runs when a new video frame is actually available
  const isRunningRef = useRef(false); // avoids stale closures inside the animation loop, and acts as an async cancellation flag for in-flight detections.
  const isDetectingRef = useRef(false); // to prevent overlapping asynchronous detectFrame calls

  const { canvasRef, draw, clean } = useDraw(width, height, {
    mirror: mirrorCamera,
    threshold,
  });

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
      let snapshotPromise: Promise<Blob | null> = Promise.resolve(null);
      if (useRecordingStore.getState().status === "recording") {
        if (!snapshotCanvasRef.current) {
          snapshotCanvasRef.current = document.createElement("canvas");
        }
        snapshotPromise = captureFrameSnapshot(
          video,
          snapshotCanvasRef.current,
        );
      }

      const keypoints = await detectFrame(video);

      if (!isRunningRef.current) {
        clean();
        return;
      }

      if (keypoints) {
        draw(keypoints);

        if (useRecordingStore.getState().status === "recording") {
          const audioTimestamp = useAudioStore.getState().currentTime;
          const snapshot = await snapshotPromise;
          if (
            isRunningRef.current &&
            useRecordingStore.getState().status === "recording"
          ) {
            useRecordingStore
              .getState()
              .pushFrame({ audioTimestamp, keypoints }, snapshot);
          }
        }
      }
    } finally {
      isDetectingRef.current = false;
    }
  });

  const startDetection = useCallback(async () => {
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
    if (!isWebcamEnabled) {
      await enableWebcam();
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

    play();
  }, [isWebcamEnabled, enableWebcam, startDetection]);

  const stopRecording = useCallback(() => {
    useRecordingStore
      .getState()
      .stopRecording(useSettingsStore.getState().mirrorCamera);
    useAudioStore.getState().pause();
  }, []);

  const cancelRecording = useCallback(() => {
    useRecordingStore.getState().cancelRecording();
  }, []);

  useEffect(() => {
    if (!ws) return;

    const handleAudioStop = () => {
      if (useRecordingStore.getState().status === "recording") {
        stopRecording();
      }
    };

    const unsubPause = ws.on("pause", handleAudioStop);
    const unsubFinish = ws.on("finish", handleAudioStop);

    return () => {
      unsubPause();
      unsubFinish();
    };
  }, [ws, stopRecording]);

  useEffect(() => {
    if (!videoRef.current) return;
    videoRef.current.srcObject = stream;
    if (stream && isModelReady) {
      startDetection();
    } else {
      stopDetection();
    }
  }, [stream, isModelReady, startDetection, stopDetection]);

  useEffect(() => {
    return () => {
      const recordingStatus = useRecordingStore.getState().status;
      if (recordingStatus === "recording") {
        stopRecording();
      } else if (recordingStatus === "countdown") {
        cancelRecording();
      }
      stopDetection();
      disableWebcam();
    };
  }, [stopRecording, cancelRecording, stopDetection, disableWebcam]);

  return {
    videoRef,
    canvasRef,
    startRecording,
    stopRecording,
    cancelRecording,
  };
};
