"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  comparePoses,
  type PoseJudgment,
  resolveVideoAspectRatio,
  scoreToPoseJudgment,
} from "@/app/(client)/_lib/pose-comparison";
import useAnimationFrame from "@/hooks/use-animation-frame";
import { drawPose, useDraw } from "@/hooks/use-draw";
import {
  type Keypoints,
  type ModelVariant,
  useMoveNetStore,
} from "@/stores/useMoveNetStore";
import { DEFAULT_SETTINGS, useSettingsStore } from "@/stores/useSettingsStore";
import { useWebcamStore } from "@/stores/useWebcamStore";
import {
  canonicalizeCapturedKeypoints,
  captureVideoFrameDataUrl,
  countValidKeypoints,
  POSE_CAPTURE_COUNTDOWN_SECONDS,
} from "../_lib/pose-test-utils";

export type CaptureStatus = "idle" | "countdown" | "capturing" | "captured";

const DEFAULT_FRAME_SIZE = { width: 640, height: 480 };

function resolveModelVariant(variant: ModelVariant | null): ModelVariant {
  return variant ?? "lightning";
}

/**
 * Coordinates webcam streaming, MoveNet loading, the left-pane 3-second
 * countdown reference capture, and the right-pane real-time pose comparison.
 */
export function usePoseTest() {
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const isMountedRef = useRef(true);

  const [settingsHydrated, setSettingsHydrated] = useState(false);
  const [frameSize, setFrameSize] = useState(DEFAULT_FRAME_SIZE);
  const [captureStatus, setCaptureStatus] = useState<CaptureStatus>("idle");
  const [countdown, setCountdown] = useState(POSE_CAPTURE_COUNTDOWN_SECONDS);
  const [capturedPhotoUrl, setCapturedPhotoUrl] = useState<string | null>(null);
  const [capturedKeypoints, setCapturedKeypoints] = useState<Keypoints | null>(
    null,
  );
  const [liveScore, setLiveScore] = useState<number | null>(null);
  const [liveJudgment, setLiveJudgment] = useState<PoseJudgment | null>(null);
  const [liveValidCount, setLiveValidCount] = useState(0);

  const cameraDeviceId = useSettingsStore((s) => s.cameraDeviceId);
  const storeMoveNetModel = useSettingsStore((s) => s.moveNetModel);
  const storeMirrorCamera = useSettingsStore((s) => s.mirrorCamera);
  const storeThreshold = useSettingsStore((s) => s.threshold);
  const storeTargetFps = useSettingsStore((s) => s.targetFps);
  const setSetting = useSettingsStore((s) => s.setSetting);

  const moveNetModel = settingsHydrated
    ? storeMoveNetModel
    : DEFAULT_SETTINGS.moveNetModel;
  const mirrorCamera = settingsHydrated
    ? storeMirrorCamera
    : DEFAULT_SETTINGS.mirrorCamera;
  const threshold = settingsHydrated
    ? storeThreshold
    : DEFAULT_SETTINGS.threshold;
  const targetFps = settingsHydrated
    ? storeTargetFps
    : DEFAULT_SETTINGS.targetFps;

  const webcamStream = useWebcamStore((s) => s.stream);
  const isWebcamEnabled = useWebcamStore((s) => s.isEnabled);
  const isWebcamLoading = useWebcamStore((s) => s.isLoading);
  const webcamError = useWebcamStore((s) => s.error);

  const isModelLoading = useMoveNetStore((s) => s.isLoading);
  const isModelReady = useMoveNetStore((s) => s.isReady);
  const loadedModelType = useMoveNetStore((s) => s.modelType);
  const modelError = useMoveNetStore((s) => s.error);

  const modelVariant = resolveModelVariant(moveNetModel);
  const isPipelineReady =
    Boolean(webcamStream) &&
    isWebcamEnabled &&
    isModelReady &&
    loadedModelType === modelVariant;

  const isPipelineReadyRef = useRef(isPipelineReady);
  isPipelineReadyRef.current = isPipelineReady;

  const mirrorCameraRef = useRef(mirrorCamera);
  mirrorCameraRef.current = mirrorCamera;

  const thresholdRef = useRef(threshold);
  thresholdRef.current = threshold;

  const capturedKeypointsRef = useRef<Keypoints | null>(capturedKeypoints);
  capturedKeypointsRef.current = capturedKeypoints;
  const capturedAspectRatioRef = useRef<number | undefined>(undefined);

  const elapsedRef = useRef(0);
  const lastVideoTimeRef = useRef(-1);
  const isDetectingRef = useRef(false);
  const inFlightDetectionRef = useRef<Promise<Keypoints | null> | null>(null);
  const captureSessionRef = useRef(0);
  const countdownTimerRef = useRef<number | null>(null);

  const capturedCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const {
    canvasRef: liveCanvasRef,
    draw: drawLive,
    clean: cleanLive,
  } = useDraw(frameSize.width, frameSize.height, {
    mirror: mirrorCamera,
    threshold,
    point: { size: 10, color: "#ffffff", fillColor: "#22d3ee" },
    segment: { width: 3.5, color: "#67e8f9" },
  });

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
    void useWebcamStore.getState().enableWebcam(cameraDeviceId ?? undefined, {
      useSelectedFallback: false,
    });
  }, [settingsHydrated, cameraDeviceId]);

  useEffect(() => {
    if (!settingsHydrated) return;
    void useMoveNetStore.getState().loadModel(modelVariant);
  }, [settingsHydrated, modelVariant]);

  useEffect(() => {
    const videos = [previewVideoRef.current, liveVideoRef.current];
    for (const video of videos) {
      if (!video) continue;
      video.srcObject = webcamStream;
      if (webcamStream) {
        void video.play().catch(() => {});
      }
    }

    if (!webcamStream) return;

    const handleEnded = () => {
      useWebcamStore.getState().disableWebcam();
    };
    const tracks = webcamStream.getVideoTracks();
    for (const track of tracks) {
      track.addEventListener("ended", handleEnded);
    }

    return () => {
      for (const track of tracks) {
        track.removeEventListener("ended", handleEnded);
      }
    };
  }, [webcamStream]);

  const clearCountdownTimer = useCallback(() => {
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    const previewVideo = previewVideoRef.current;
    const liveVideo = liveVideoRef.current;

    return () => {
      isMountedRef.current = false;
      captureSessionRef.current++;
      clearCountdownTimer();
      if (previewVideo) previewVideo.srcObject = null;
      if (liveVideo) liveVideo.srcObject = null;
      useWebcamStore.getState().disableWebcam();
    };
  }, [clearCountdownTimer]);

  // Keep the left skeleton canvas synchronized with capturedKeypoints & threshold
  useEffect(() => {
    const canvas = capturedCanvasRef.current;
    if (!canvas) return;

    const dpr =
      typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    canvas.width = Math.round(frameSize.width * dpr);
    canvas.height = Math.round(frameSize.height * dpr);

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, frameSize.width, frameSize.height);

    if (captureStatus === "captured" && capturedKeypoints) {
      drawPose(ctx, capturedKeypoints, frameSize.width, frameSize.height, {
        mirror: false,
        threshold,
        point: { size: 10, color: "#ffffff", fillColor: "#d946ef" },
        segment: { width: 3.5, color: "#f8fafc" },
      });
    }
  }, [
    captureStatus,
    capturedKeypoints,
    frameSize.width,
    frameSize.height,
    threshold,
  ]);

  const fpsInterval = 1000 / Math.max(1, targetFps || 30);

  const { start: startLoop, stop: stopLoop } = useAnimationFrame(
    async (deltaTime) => {
      if (!isMountedRef.current || !isPipelineReadyRef.current) return;

      elapsedRef.current += deltaTime;
      if (elapsedRef.current < fpsInterval) return;
      elapsedRef.current %= fpsInterval;

      const video = liveVideoRef.current;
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

      const detectionPromise = useMoveNetStore.getState().detectFrame(video);
      inFlightDetectionRef.current = detectionPromise;

      try {
        const keypoints = await detectionPromise;
        if (!isMountedRef.current || !isPipelineReadyRef.current) {
          cleanLive();
          return;
        }

        if (!keypoints) {
          cleanLive();
          setLiveValidCount(0);
          if (capturedKeypointsRef.current) {
            setLiveScore(0);
            setLiveJudgment(scoreToPoseJudgment(0));
          } else {
            setLiveScore(null);
            setLiveJudgment(null);
          }
          return;
        }

        drawLive(keypoints);
        setLiveValidCount(countValidKeypoints(keypoints, thresholdRef.current));

        const target = capturedKeypointsRef.current;
        if (target) {
          const score = comparePoses(keypoints, target, {
            mirrorCamera: mirrorCameraRef.current,
            threshold: thresholdRef.current,
            targetThreshold: thresholdRef.current,
            playerAspectRatio: resolveVideoAspectRatio(
              video.videoWidth,
              video.videoHeight,
            ),
            targetAspectRatio: capturedAspectRatioRef.current,
          });
          setLiveScore(score);
          setLiveJudgment(scoreToPoseJudgment(score));
        } else {
          setLiveScore(null);
          setLiveJudgment(null);
        }
      } finally {
        if (inFlightDetectionRef.current === detectionPromise) {
          inFlightDetectionRef.current = null;
        }
        isDetectingRef.current = false;
      }
    },
  );

  useEffect(() => {
    if (isPipelineReady) {
      elapsedRef.current = 0;
      lastVideoTimeRef.current = -1;
      startLoop();
    } else {
      stopLoop();
      cleanLive();
      setLiveScore(null);
      setLiveJudgment(null);
      setLiveValidCount(0);
    }

    return () => {
      stopLoop();
    };
  }, [isPipelineReady, startLoop, stopLoop, cleanLive]);

  const handleVideoLoadedMetadata = useCallback(() => {
    const video = liveVideoRef.current;
    if (!video || video.videoWidth <= 0 || video.videoHeight <= 0) return;

    setFrameSize((prev) =>
      prev.width === video.videoWidth && prev.height === video.videoHeight
        ? prev
        : { width: video.videoWidth, height: video.videoHeight },
    );
  }, []);

  const executeCapture = useCallback(async (sessionId: number) => {
    const video = liveVideoRef.current;
    if (!video || !isPipelineReadyRef.current) {
      if (isMountedRef.current && captureSessionRef.current === sessionId) {
        setCaptureStatus("idle");
      }
      return;
    }

    setCaptureStatus("capturing");

    const mirrorAtCapture = mirrorCameraRef.current;
    const captureAspectRatio = resolveVideoAspectRatio(
      video.videoWidth,
      video.videoHeight,
    );
    const photoUrl = captureVideoFrameDataUrl(video, mirrorAtCapture);

    if (inFlightDetectionRef.current) {
      await inFlightDetectionRef.current.catch(() => null);
    }

    if (!isMountedRef.current || captureSessionRef.current !== sessionId) {
      return;
    }

    isDetectingRef.current = true;
    const detectionPromise = useMoveNetStore.getState().detectFrame(video);
    inFlightDetectionRef.current = detectionPromise;

    try {
      const rawKeypoints = await detectionPromise;
      if (!isMountedRef.current || captureSessionRef.current !== sessionId) {
        return;
      }

      const canonical = rawKeypoints
        ? canonicalizeCapturedKeypoints(rawKeypoints, mirrorAtCapture)
        : null;

      capturedAspectRatioRef.current = canonical
        ? captureAspectRatio
        : undefined;
      setCapturedPhotoUrl(photoUrl);
      setCapturedKeypoints(canonical);
      setCaptureStatus("captured");
    } finally {
      if (inFlightDetectionRef.current === detectionPromise) {
        inFlightDetectionRef.current = null;
      }
      isDetectingRef.current = false;
    }
  }, []);

  const startCaptureCountdown = useCallback(() => {
    if (!isPipelineReadyRef.current) return;

    clearCountdownTimer();
    const sessionId = ++captureSessionRef.current;

    setCapturedPhotoUrl(null);
    capturedAspectRatioRef.current = undefined;
    setCapturedKeypoints(null);
    setLiveScore(null);
    setLiveJudgment(null);
    setCountdown(POSE_CAPTURE_COUNTDOWN_SECONDS);
    setCaptureStatus("countdown");

    let remaining = POSE_CAPTURE_COUNTDOWN_SECONDS;
    countdownTimerRef.current = window.setInterval(() => {
      if (!isMountedRef.current || captureSessionRef.current !== sessionId) {
        clearCountdownTimer();
        return;
      }

      remaining -= 1;
      if (remaining > 0) {
        setCountdown(remaining);
        return;
      }

      clearCountdownTimer();
      void executeCapture(sessionId);
    }, 1000);
  }, [clearCountdownTimer, executeCapture]);

  const resetCapture = useCallback(() => {
    captureSessionRef.current++;
    clearCountdownTimer();
    setCapturedPhotoUrl(null);
    capturedAspectRatioRef.current = undefined;
    setCapturedKeypoints(null);
    setLiveScore(null);
    setLiveJudgment(null);
    setCountdown(POSE_CAPTURE_COUNTDOWN_SECONDS);
    setCaptureStatus("idle");
  }, [clearCountdownTimer]);

  const retrySetup = useCallback(async () => {
    const { cameraDeviceId: deviceId, moveNetModel: storedModel } =
      useSettingsStore.getState();
    await Promise.allSettled([
      useWebcamStore.getState().enableWebcam(deviceId ?? undefined, {
        useSelectedFallback: false,
      }),
      useMoveNetStore.getState().loadModel(resolveModelVariant(storedModel)),
    ]);
  }, []);

  const setModelVariant = useCallback(
    (variant: ModelVariant) => {
      setSetting("moveNetModel", variant);
    },
    [setSetting],
  );

  const setMirrorCamera = useCallback(
    (mirror: boolean) => {
      setSetting("mirrorCamera", mirror);
    },
    [setSetting],
  );

  const setThreshold = useCallback(
    (value: number) => {
      setSetting("threshold", Math.round(value * 100) / 100);
    },
    [setSetting],
  );

  const capturedValidCount = countValidKeypoints(capturedKeypoints, threshold);

  return {
    previewVideoRef,
    liveVideoRef,
    capturedCanvasRef,
    liveCanvasRef,
    frameSize,
    captureStatus,
    countdown,
    capturedPhotoUrl,
    capturedKeypoints,
    capturedValidCount,
    liveScore,
    liveJudgment,
    liveValidCount,
    isPipelineReady,
    isWebcamLoading,
    isWebcamEnabled,
    webcamError,
    isModelLoading,
    modelError,
    modelVariant,
    mirrorCamera,
    threshold,
    handleVideoLoadedMetadata,
    startCaptureCountdown,
    resetCapture,
    retrySetup,
    setModelVariant,
    setMirrorCamera,
    setThreshold,
  };
}
