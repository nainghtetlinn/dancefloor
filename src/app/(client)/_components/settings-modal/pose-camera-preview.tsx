"use client";

import { Loader2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import useAnimationFrame from "@/hooks/use-animation-frame";
import { useDraw } from "@/hooks/use-draw";
import {
  type Keypoints,
  type ModelVariant,
  useMoveNetStore,
} from "@/stores/useMoveNetStore";
import { CameraPreview } from "./camera-preview";

const DEFAULT_FRAME_SIZE = { width: 640, height: 480 };

interface PoseCameraPreviewProps {
  deviceId: string | null;
  mirror: boolean;
  moveNetModel: ModelVariant | null;
  threshold: number;
  targetFps: number;
}

export function PoseCameraPreview({
  deviceId,
  mirror,
  moveNetModel,
  threshold,
  targetFps,
}: PoseCameraPreviewProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const isMountedRef = useRef(true);
  const isPipelineReadyRef = useRef(false);
  const isDetectingRef = useRef(false);
  const elapsedRef = useRef(0);
  const lastVideoTimeRef = useRef(-1);
  const lastKeypointsRef = useRef<Keypoints | null>(null);

  const [stream, setStream] = useState<MediaStream | null>(null);
  const [frameSize, setFrameSize] = useState(DEFAULT_FRAME_SIZE);

  const isModelLoading = useMoveNetStore((state) => state.isLoading);
  const isModelReady = useMoveNetStore((state) => state.isReady);
  const loadedModelType = useMoveNetStore((state) => state.modelType);
  const modelError = useMoveNetStore((state) => state.error);

  const modelVariant: ModelVariant = moveNetModel ?? "lightning";
  const isPipelineReady =
    stream !== null && isModelReady && loadedModelType === modelVariant;

  const { canvasRef, draw, clean } = useDraw(
    frameSize.width,
    frameSize.height,
    {
      mirror,
      threshold,
      point: { size: 8, color: "#ffffff", fillColor: "#22d3ee" },
      segment: { width: 2.5, color: "#67e8f9" },
    },
  );

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    isPipelineReadyRef.current = isPipelineReady;
  }, [isPipelineReady]);

  useEffect(() => {
    void useMoveNetStore.getState().loadModel(modelVariant);
  }, [modelVariant]);

  const fpsInterval = 1000 / Math.max(1, targetFps || 30);

  const { start: startLoop, stop: stopLoop } = useAnimationFrame(
    async (deltaTime) => {
      if (!isMountedRef.current || !isPipelineReadyRef.current) return;

      elapsedRef.current += deltaTime;
      if (elapsedRef.current < fpsInterval) return;
      elapsedRef.current %= fpsInterval;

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
        const keypoints = await useMoveNetStore.getState().detectFrame(video);
        if (!isMountedRef.current || !isPipelineReadyRef.current) {
          lastKeypointsRef.current = null;
          clean();
          return;
        }

        if (!keypoints) {
          lastKeypointsRef.current = null;
          clean();
          return;
        }

        lastKeypointsRef.current = keypoints;
        draw(keypoints);
      } finally {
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
      lastKeypointsRef.current = null;
      clean();
    }

    return () => {
      stopLoop();
    };
  }, [isPipelineReady, startLoop, stopLoop, clean]);

  // Redraw immediately when threshold or mirror changes so slider feedback feels instant
  useEffect(() => {
    if (
      isPipelineReady &&
      lastKeypointsRef.current &&
      threshold >= 0 &&
      typeof mirror === "boolean"
    ) {
      draw(lastKeypointsRef.current);
    }
  }, [isPipelineReady, draw, threshold, mirror]);

  const handleVideoLoadedMetadata = useCallback((video: HTMLVideoElement) => {
    if (video.videoWidth <= 0 || video.videoHeight <= 0) return;

    setFrameSize((prev) =>
      prev.width === video.videoWidth && prev.height === video.videoHeight
        ? prev
        : { width: video.videoWidth, height: video.videoHeight },
    );
  }, []);

  const isShowLoadingOverlay =
    stream !== null &&
    !modelError &&
    (isModelLoading || !isModelReady || loadedModelType !== modelVariant);

  return (
    <CameraPreview
      deviceId={deviceId}
      mirror={mirror}
      videoRef={videoRef}
      onStreamChange={setStream}
      onVideoLoadedMetadata={handleVideoLoadedMetadata}
      overlay={
        <>
          <canvas
            ref={canvasRef}
            className="pointer-events-none absolute inset-0 size-full object-cover"
          />
          {isShowLoadingOverlay && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center gap-2 bg-background/50 text-foreground text-xs backdrop-blur-xs">
              <Loader2 className="size-4 animate-spin" />
              <span>Loading model...</span>
            </div>
          )}
        </>
      }
    />
  );
}
