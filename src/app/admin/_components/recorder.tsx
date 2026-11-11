"use client";

import { FlipHorizontal, Video, VideoOff } from "lucide-react";
import { useCallback, useEffect, useRef } from "react";
import { CameraDeviceSelect } from "@/components/camera-devices-select";
import { ModelSelect } from "@/components/model-select";
import { PoseCanvas } from "@/components/pose-canvas";
import { Slider } from "@/components/ui/slider";
import { Toggle } from "@/components/ui/toggle";
import useAnimationFrame from "@/hooks/use-animation-frame";
import { useDraw } from "@/hooks/use-draw";
import { useWebcam } from "@/hooks/use-webcam";
import { useMoveNetStore } from "@/stores/useMoveNetStore";
import { useSettingsStore } from "@/stores/useSettingsStore";

interface Props {
  width?: number;
  height?: number;
}

const FPS_INTERVAL = 1000 / 30;

export const Recorder = ({ width = 640, height = 480 }: Props) => {
  const cameraDeviceId = useSettingsStore((state) => state.cameraDeviceId);
  const mirrorCamera = useSettingsStore((state) => state.mirrorCamera);

  const moveNetModel = useSettingsStore((state) => state.moveNetModel);
  const threshold = useSettingsStore((state) => state.threshold);

  const setSetting = useSettingsStore((state) => state.setSetting);

  const isModelLoading = useMoveNetStore((state) => state.isLoading);
  const loadedModel = useMoveNetStore((state) => state.modelType);
  const loadModel = useMoveNetStore((state) => state.loadModel);
  const detectFrame = useMoveNetStore((state) => state.detectFrame);

  const {
    videoRef,
    isEnable: isWebcamEnable,
    isError: isWebcamError,
    enable,
    disable,
    changeDevice,
  } = useWebcam(width, height);

  const { canvasRef, draw, clean } = useDraw(width, height, {
    mirror: mirrorCamera,
    threshold,
  });

  const isRunningRef = useRef(false);
  const elapsedRef = useRef(0);
  const lastVideoTimeRef = useRef(-1);
  const isDetectingRef = useRef(false);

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

  useEffect(() => {
    if (isWebcamEnable && loadedModel && !isModelLoading) {
      startDetection();
    } else {
      stopDetection();
    }

    return () => {
      stopDetection();
    };
  }, [
    isWebcamEnable,
    loadedModel,
    isModelLoading,
    startDetection,
    stopDetection,
  ]);

  useEffect(() => {
    return () => {
      stopDetection();
      disable();
    };
  }, [stopDetection, disable]);

  return (
    <div>
      {/* Toolbar */}
      <div className="flex items-center gap-2 py-2">
        <Toggle
          variant={"outline"}
          pressed={isWebcamEnable}
          onPressedChange={(e) => {
            if (e) {
              enable(cameraDeviceId ?? undefined);
              if (!loadedModel) loadModel(moveNetModel ?? "lightning");
            } else {
              disable();
            }
          }}
        >
          {isWebcamEnable ? <Video /> : <VideoOff />} Camera
        </Toggle>
        <Toggle
          variant={"outline"}
          pressed={mirrorCamera}
          onPressedChange={(e) => setSetting("mirrorCamera", e)}
        >
          <FlipHorizontal />
          Flip / Mirror
        </Toggle>
        <CameraDeviceSelect
          deviceId={cameraDeviceId}
          onSelect={(deviceId) => {
            setSetting("cameraDeviceId", deviceId);
            changeDevice(deviceId);
          }}
          className="grow"
        />
        <ModelSelect
          disabled={isModelLoading}
          model={moveNetModel}
          onSelect={(model) => {
            setSetting("moveNetModel", model);
            loadModel(model);
          }}
        />
      </div>

      {/* Threshold slider */}
      <div className="flex items-center gap-3 py-2">
        <span className="shrink-0 text-muted-foreground text-xs">
          Threshold
        </span>
        <Slider
          min={0}
          max={1}
          step={0.01}
          value={[threshold]}
          onValueChange={(val) =>
            setSetting("threshold", Array.isArray(val) ? val[0] : val)
          }
          className="flex-1"
          aria-label="Keypoint confidence threshold"
        />
        <span className="w-8 text-right font-mono text-muted-foreground text-xs tabular-nums">
          {threshold.toFixed(2)}
        </span>
      </div>

      {/* Video container */}
      <div className="relative">
        <PoseCanvas videoRef={videoRef} canvasRef={canvasRef} />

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
            Loading {moveNetModel || "default model"} ...
          </p>
        )}
      </div>
    </div>
  );
};
