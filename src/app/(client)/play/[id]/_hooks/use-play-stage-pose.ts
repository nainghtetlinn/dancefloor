"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  type Keypoints,
  type ModelVariant,
  useMoveNetStore,
} from "@/stores/useMoveNetStore";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { useWebcamStore } from "@/stores/useWebcamStore";
import {
  type CameraReadiness,
  isCameraMonitorVisible,
  type MoveNetReadiness,
  type PlayStageCameraMode,
  resolveCameraReadiness,
  resolveMoveNetReadiness,
  resolveMoveNetVariant,
  resolvePlayStageCameraMode,
  resolveStageSetupRetryAction,
  type StageSetupRetryAction,
} from "../_lib/play-stage-session";
import {
  createPoseDetectionGate,
  type PoseDetectionGate,
} from "../_lib/pose-detection-gate";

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
 * Prepares the Player's persisted webcam device and MoveNet model into the inline
 * Camera Monitor video pipeline, cleans up the stream on unmount, and handles
 * Practice Mode fallback & retry.
 */
export function usePlayStagePose() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const isMountedRef = useRef(true);
  const detectionGateRef = useRef<PoseDetectionGate>(createPoseDetectionGate());
  const cameraModeRef = useRef<PlayStageCameraMode>("preparing");
  const [cameraSetupSettled, setCameraSetupSettled] = useState(false);
  const [modelSetupSettled, setModelSetupSettled] = useState(false);
  const [cameraVideoSize, setCameraVideoSize] = useState<{
    width: number;
    height: number;
  }>({ width: 0, height: 0 });
  const poseSetupSettled = cameraSetupSettled && modelSetupSettled;
  const [isRetryingSetup, setIsRetryingSetup] = useState(false);
  const [settingsHydrated, setSettingsHydrated] = useState(false);

  const cameraDeviceId = useSettingsStore((state) => state.cameraDeviceId);
  const moveNetModel = useSettingsStore((state) => state.moveNetModel);
  const webcamStream = useWebcamStore((state) => state.stream);
  const isWebcamEnabled = useWebcamStore((state) => state.isEnabled);
  const isModelLoading = useMoveNetStore((state) => state.isLoading);
  const isModelReady = useMoveNetStore((state) => state.isReady);
  const loadedModelType = useMoveNetStore((state) => state.modelType);

  useEffect(() => {
    const persistApi = useSettingsStore.persist;
    if (!persistApi || persistApi.hasHydrated()) {
      setSettingsHydrated(true);
      return;
    }
    return persistApi.onFinishHydration(() => {
      setSettingsHydrated(true);
    });
  }, []);

  useEffect(() => {
    if (!settingsHydrated) return;
    let cancelled = false;
    const variant = resolveMoveNetVariant(moveNetModel);

    void (async () => {
      try {
        await useWebcamStore
          .getState()
          .enableWebcam(cameraDeviceId ?? undefined, {
            useSelectedFallback: false,
          });
      } catch {
        // Fallback to Practice Mode handled via store state
      } finally {
        if (!cancelled && isMountedRef.current) {
          setCameraSetupSettled(true);
        }
      }
    })();

    void (async () => {
      try {
        await useMoveNetStore.getState().loadModel(variant);
      } catch {
        // Fallback to Practice Mode handled via store state
      } finally {
        if (!cancelled && isMountedRef.current) {
          setModelSetupSettled(true);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [settingsHydrated, cameraDeviceId, moveNetModel]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    video.srcObject = webcamStream;
    if (!webcamStream) {
      setCameraVideoSize({ width: 0, height: 0 });
      return;
    }

    const syncCameraDimensions = () => {
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        setCameraVideoSize((prev) =>
          prev.width === video.videoWidth && prev.height === video.videoHeight
            ? prev
            : { width: video.videoWidth, height: video.videoHeight },
        );
      }
    };

    syncCameraDimensions();
    void video.play().catch(() => {});

    const handleVideoTrackEnded = () => {
      useWebcamStore.getState().disableWebcam();
    };

    video.addEventListener("loadedmetadata", syncCameraDimensions);
    video.addEventListener("resize", syncCameraDimensions);

    const videoTracks = webcamStream.getVideoTracks();
    for (const videoTrack of videoTracks) {
      videoTrack.addEventListener("ended", handleVideoTrackEnded);
    }

    return () => {
      video.removeEventListener("loadedmetadata", syncCameraDimensions);
      video.removeEventListener("resize", syncCameraDimensions);
      for (const videoTrack of videoTracks) {
        videoTrack.removeEventListener("ended", handleVideoTrackEnded);
      }
    };
  }, [webcamStream]);

  // Reset pose setup state synchronously before Next.js <Activity> hides the route
  useLayoutEffect(() => {
    return () => {
      detectionGateRef.current.halt();
      setCameraSetupSettled(false);
      setModelSetupSettled(false);
      setIsRetryingSetup(false);
      setCameraVideoSize({ width: 0, height: 0 });
    };
  }, []);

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

  const targetModelVariant = resolveMoveNetVariant(moveNetModel);
  const showCameraMonitor = isCameraMonitorVisible({
    hasStream: webcamStream !== null,
    isWebcamEnabled,
  });
  const cameraReadiness: CameraReadiness = resolveCameraReadiness({
    hasStream: webcamStream !== null,
    isWebcamEnabled,
  });
  const moveNetReadiness: MoveNetReadiness = resolveMoveNetReadiness({
    isModelLoading: isModelLoading || !modelSetupSettled,
    isModelReady: isModelReady && loadedModelType === targetModelVariant,
  });
  const retryAction: StageSetupRetryAction = resolveStageSetupRetryAction(
    cameraReadiness,
    moveNetReadiness,
  );
  const cameraMode = resolvePlayStageCameraMode({
    setupSettled: poseSetupSettled,
    hasStream: webcamStream !== null,
    isWebcamEnabled,
    isModelReady: isModelReady && loadedModelType === targetModelVariant,
  });
  cameraModeRef.current = cameraMode;

  const handleRetrySetup = useCallback(async () => {
    if (isRetryingSetup || !retryAction) return;
    setIsRetryingSetup(true);
    try {
      const {
        cameraDeviceId: persistedCameraId,
        moveNetModel: persistedModel,
      } = useSettingsStore.getState();

      if (retryAction === "enable-camera") {
        await useWebcamStore
          .getState()
          .enableWebcam(persistedCameraId ?? undefined, {
            useSelectedFallback: false,
          })
          .catch(() => {});
        if (isMountedRef.current) {
          setCameraSetupSettled(true);
        }
      } else if (retryAction === "retry-model") {
        await useMoveNetStore
          .getState()
          .loadModel(resolveMoveNetVariant(persistedModel))
          .catch(() => {});
        if (isMountedRef.current) {
          setModelSetupSettled(true);
        }
      } else {
        await prepareCameraAndModel(persistedCameraId, persistedModel);
        if (isMountedRef.current) {
          setCameraSetupSettled(true);
          setModelSetupSettled(true);
        }
      }
    } finally {
      if (isMountedRef.current) {
        setIsRetryingSetup(false);
      }
    }
  }, [isRetryingSetup, retryAction]);

  const resetPoseDetectionGuards = useCallback(() => {
    detectionGateRef.current.halt();
  }, []);

  const getPendingDetectionSampleTime = useCallback(() => {
    return detectionGateRef.current.getPendingSampleTime();
  }, []);

  const triggerPoseDetection = useCallback(
    (sampleTime: number, onResult: (keypoints: Keypoints | null) => void) => {
      if (cameraModeRef.current !== "ready") {
        return;
      }

      const video = videoRef.current;
      if (!video || video.readyState < 2) {
        return;
      }

      const targetFps = useSettingsStore.getState().targetFps;
      const minIntervalMs =
        Number.isFinite(targetFps) && targetFps > 0 ? 1000 / targetFps : 0;

      detectionGateRef.current.trigger({
        sampleTime,
        videoTime: video.currentTime,
        minIntervalMs,
        detect: () => useMoveNetStore.getState().detectFrame(video),
        isActive: () =>
          isMountedRef.current && cameraModeRef.current === "ready",
        onResult,
      });
    },
    [],
  );

  return {
    videoRef,
    cameraVideoSize,
    poseSetupSettled,
    cameraSetupSettled,
    modelSetupSettled,
    cameraMode,
    cameraReadiness,
    moveNetReadiness,
    retryAction,
    showCameraMonitor,
    isRetryingSetup,
    handleRetrySetup,
    triggerPoseDetection,
    resetPoseDetectionGuards,
    getPendingDetectionSampleTime,
  };
}
