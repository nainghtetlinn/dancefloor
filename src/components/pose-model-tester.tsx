"use client";

import { useEffect, useRef } from "react";
import { type Keypoints, useModelStore } from "@/stores/useModelStore";
import { useSettingsStore } from "@/stores/useSettingsStore";

// MoveNet 17 keypoint skeletal edges for visualization
const POSE_CONNECTIONS: [number, number][] = [
  [0, 1],
  [0, 2],
  [1, 3],
  [2, 4], // Facial features
  [5, 6],
  [5, 7],
  [7, 9],
  [6, 8],
  [8, 10], // Arms / Torso top
  [5, 11],
  [6, 12],
  [11, 12], // Torso sides & hips
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16], // Legs
];

const MIN_CONFIDENCE = 0.35;

const drawKeypoints = (
  keypoints: Keypoints,
  canvas: HTMLCanvasElement,
  videoWidth: number,
  videoHeight: number,
) => {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Account for center-crop mapping performed during inference
  const isWider = videoWidth > videoHeight;
  const cropSize = isWider ? videoHeight : videoWidth;
  const offsetX = isWider ? (videoWidth - videoHeight) / 2 : 0;
  const offsetY = isWider ? 0 : (videoHeight - videoWidth) / 2;

  const screenCoords = keypoints.map(([y, x, score]) => ({
    x: offsetX + x * cropSize,
    y: offsetY + y * cropSize,
    score,
  }));

  // Draw skeletal lines
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#22c55e";
  for (const [startIdx, endIdx] of POSE_CONNECTIONS) {
    const p1 = screenCoords[startIdx];
    const p2 = screenCoords[endIdx];

    if (p1.score >= MIN_CONFIDENCE && p2.score >= MIN_CONFIDENCE) {
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }
  }

  // Draw keypoint joints
  for (const point of screenCoords) {
    if (point.score >= MIN_CONFIDENCE) {
      ctx.beginPath();
      ctx.arc(point.x, point.y, 5, 0, 2 * Math.PI);
      ctx.fillStyle = "#38bdf8";
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
    }
  }
};

export function PoseModelTester() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafId = useRef<number | null>(null);
  const isRunningRef = useRef(false);

  // Reactive UI subscriptions
  const moveNetModel = useSettingsStore((s) => s.moveNetModel);
  const mirrorCamera = useSettingsStore((s) => s.mirrorCamera);
  const loading = useModelStore((s) => s.loading);
  const loadedType = useModelStore((s) => s.loadedType);
  const error = useModelStore((s) => s.error);

  // 1. Synchronize the model instance whenever useSettingsStore changes
  useEffect(() => {
    useModelStore.getState().ensureModel(moveNetModel);
  }, [moveNetModel]);

  // 2. Setup webcam and continuous inference loop
  useEffect(() => {
    let isMounted = true;
    let mediaStream: MediaStream | null = null;
    isRunningRef.current = true;

    async function initWebcamAndLoop() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: 640, height: 480, facingMode: "user" },
          audio: false,
        });

        // If Strict Mode unmounted while getUserMedia was awaiting, stop tracks and exit
        if (!isMounted) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        mediaStream = stream;

        if (videoRef.current) {
          videoRef.current.srcObject = stream;

          // Wait until video metadata is loaded before attempting play
          videoRef.current.onloadedmetadata = async () => {
            if (!isMounted || !videoRef.current) return;
            try {
              await videoRef.current.play();
              runInferenceLoop();
            } catch (err: unknown) {
              // Silently ignore browser-aborted play calls on unmount
              if (err instanceof Error && err.name !== "AbortError") {
                console.error("Video playback failed:", err);
              }
            }
          };
        }
      } catch (err) {
        if (isMounted) {
          console.error("Failed to initialize webcam:", err);
        }
      }
    }

    const runInferenceLoop = async () => {
      if (!isRunningRef.current) return;

      const video = videoRef.current;
      const canvas = canvasRef.current;

      if (video && canvas && video.readyState >= 2) {
        if (
          canvas.width !== video.videoWidth ||
          canvas.height !== video.videoHeight
        ) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
        }

        const keypoints = await useModelStore.getState().detect(video);

        if (keypoints) {
          drawKeypoints(keypoints, canvas, video.videoWidth, video.videoHeight);
        }
      }

      rafId.current = requestAnimationFrame(runInferenceLoop);
    };

    initWebcamAndLoop();

    return () => {
      isMounted = false;
      isRunningRef.current = false;

      if (rafId.current) {
        cancelAnimationFrame(rafId.current);
      }

      if (mediaStream) {
        mediaStream.getTracks().forEach((track) => {
          track.stop();
        });
      }

      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };
  }, []);

  return (
    <div className="relative inline-flex flex-col items-center gap-3">
      {/* HUD Info */}
      <div className="flex items-center gap-4 text-xs font-mono text-neutral-300">
        <span>
          Requested: <strong className="text-white">{moveNetModel}</strong>
        </span>
        <span>
          Loaded:{" "}
          <strong className="text-emerald-400">{loadedType ?? "none"}</strong>
        </span>
        {loading && (
          <span className="text-amber-400 animate-pulse">
            Compiling model...
          </span>
        )}
        {error && <span className="text-rose-400">{error}</span>}
      </div>

      {/* Viewport */}
      <div className="relative overflow-hidden rounded-xl bg-black border border-neutral-800">
        <div
          className={`relative h-[480px] w-[640px] ${mirrorCamera ? "-scale-x-100" : ""}`}
        >
          <video
            ref={videoRef}
            playsInline
            muted
            className="block h-full w-full object-cover"
          />
          <canvas
            ref={canvasRef}
            className="pointer-events-none absolute inset-0 h-full w-full"
          />
        </div>

        {loading && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/60 backdrop-blur-xs">
            <span className="font-sans text-sm font-medium text-white">
              Switching to {moveNetModel.toUpperCase()}...
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
