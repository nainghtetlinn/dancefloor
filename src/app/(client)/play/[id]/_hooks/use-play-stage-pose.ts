"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  type Keypoints,
  type ModelVariant,
  useMoveNetStore,
} from "@/stores/useMoveNetStore";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { useWebcamStore } from "@/stores/useWebcamStore";
import {
  type PlayStageCameraMode,
  resolveMoveNetVariant,
  resolvePlayStageCameraMode,
} from "../_lib/play-stage-session";

async function prepareCameraAndModel(
  cameraDeviceId: string | null,
  moveNetModel: ModelVariant | null,
): Promise<void> {
  const variant = resolveMoveNetVariant(moveNetModel);
  await Promise.allSettled([
    useWebcamStore.getState().enableWebcam(cameraDeviceId ?? undefined, {
      useSelectedFallback: false,
    }),
    useMoveNetStore.getState().loadModel(variant),
  ]);
}

/**
 * Prepares the Player's persisted webcam device and MoveNet model into a hidden
 * inline video pipeline, cleans up the stream on unmount, and handles Practice Mode
 * fallback & retry.
 */
export function usePlayStagePose() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const isMountedRef = useRef(true);
  const isDetectingRef = useRef(false);
  const pendingSampleTimeRef = useRef<number | null>(null);
  const lastVideoTimeRef = useRef(-1);
  const detectionGenerationRef = useRef(0);
  const cameraModeRef = useRef<PlayStageCameraMode>("preparing");
  const [poseSetupSettled, setPoseSetupSettled] = useState(false);
  const [isRetryingCamera, setIsRetryingCamera] = useState(false);
  const [settingsHydrated, setSettingsHydrated] = useState(() =>
    useSettingsStore.persist.hasHydrated(),
  );

  const cameraDeviceId = useSettingsStore((state) => state.cameraDeviceId);
  const moveNetModel = useSettingsStore((state) => state.moveNetModel);
  const webcamStream = useWebcamStore((state) => state.stream);
  const isWebcamEnabled = useWebcamStore((state) => state.isEnabled);
  const isModelReady = useMoveNetStore((state) => state.isReady);
  const loadedModelType = useMoveNetStore((state) => state.modelType);

  useEffect(() => {
    if (settingsHydrated) return;
    return useSettingsStore.persist.onFinishHydration(() => {
      setSettingsHydrated(true);
    });
  }, [settingsHydrated]);

  useEffect(() => {
    if (!settingsHydrated) return;
    let cancelled = false;

    void prepareCameraAndModel(cameraDeviceId, moveNetModel).then(() => {
      if (!cancelled && isMountedRef.current) {
        setPoseSetupSettled(true);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [settingsHydrated, cameraDeviceId, moveNetModel]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    video.srcObject = webcamStream;
    if (!webcamStream) return;

    void video.play().catch(() => {});

    const handleVideoTrackEnded = () => {
      useWebcamStore.getState().disableWebcam();
    };

    const videoTracks = webcamStream.getVideoTracks();
    for (const videoTrack of videoTracks) {
      videoTrack.addEventListener("ended", handleVideoTrackEnded);
    }

    return () => {
      for (const videoTrack of videoTracks) {
        videoTrack.removeEventListener("ended", handleVideoTrackEnded);
      }
    };
  }, [webcamStream]);

  useEffect(() => {
    isMountedRef.current = true;
    const video = videoRef.current;
    return () => {
      isMountedRef.current = false;
      if (video) {
        video.srcObject = null;
      }
      useWebcamStore.getState().disableWebcam();
    };
  }, []);

  const handleRetryCamera = useCallback(async () => {
    if (isRetryingCamera) return;
    setIsRetryingCamera(true);
    try {
      const {
        cameraDeviceId: persistedCameraId,
        moveNetModel: persistedModel,
      } = useSettingsStore.getState();
      await prepareCameraAndModel(persistedCameraId, persistedModel);
      if (isMountedRef.current) {
        setPoseSetupSettled(true);
      }
    } finally {
      if (isMountedRef.current) {
        setIsRetryingCamera(false);
      }
    }
  }, [isRetryingCamera]);

  const targetModelVariant = resolveMoveNetVariant(moveNetModel);
  const cameraMode = resolvePlayStageCameraMode({
    setupSettled: poseSetupSettled,
    hasStream: webcamStream !== null,
    isWebcamEnabled,
    isModelReady: isModelReady && loadedModelType === targetModelVariant,
  });
  cameraModeRef.current = cameraMode;

  const resetPoseDetectionGuards = useCallback(() => {
    detectionGenerationRef.current += 1;
    lastVideoTimeRef.current = -1;
    pendingSampleTimeRef.current = null;
  }, []);

  const getPendingDetectionSampleTime = useCallback(() => {
    return isDetectingRef.current ? pendingSampleTimeRef.current : null;
  }, []);

  const triggerPoseDetection = useCallback(
    (sampleTime: number, onResult: (keypoints: Keypoints | null) => void) => {
      if (cameraModeRef.current !== "ready" || isDetectingRef.current) {
        return;
      }

      const video = videoRef.current;
      if (
        !video ||
        video.readyState < 2 ||
        video.currentTime === lastVideoTimeRef.current
      ) {
        return;
      }

      isDetectingRef.current = true;
      pendingSampleTimeRef.current = sampleTime;
      lastVideoTimeRef.current = video.currentTime;
      const generation = detectionGenerationRef.current;

      void useMoveNetStore
        .getState()
        .detectFrame(video)
        .then((keypoints) => {
          if (
            !isMountedRef.current ||
            cameraModeRef.current !== "ready" ||
            detectionGenerationRef.current !== generation
          ) {
            return;
          }
          onResult(keypoints);
        })
        .finally(() => {
          isDetectingRef.current = false;
          if (detectionGenerationRef.current === generation) {
            pendingSampleTimeRef.current = null;
          }
        });
    },
    [],
  );

  return {
    videoRef,
    poseSetupSettled,
    cameraMode,
    isRetryingCamera,
    handleRetryCamera,
    triggerPoseDetection,
    resetPoseDetectionGuards,
    getPendingDetectionSampleTime,
  };
}
