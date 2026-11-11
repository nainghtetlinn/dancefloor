import type { RefObject } from "react";
import { useSettingsStore } from "@/stores/useSettingsStore";

export const PoseCanvas = ({
  width = 640,
  height = 480,
  videoRef,
  canvasRef,
}: {
  width?: number;
  height?: number;
  videoRef?: RefObject<HTMLVideoElement | null>;
  canvasRef?: RefObject<HTMLCanvasElement | null>;
}) => {
  const mirrorCamera = useSettingsStore((state) => state.mirrorCamera);

  return (
    <div className="relative border border-border">
      <div
        style={{ width, height }}
        className="relative overflow-hidden bg-black"
      >
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          width={width}
          height={height}
          style={{
            transform: mirrorCamera ? "scaleX(-1)" : "none",
          }}
        />
        <canvas
          ref={canvasRef}
          width={width}
          height={height}
          className="pointer-events-none absolute inset-0 z-10"
        />
      </div>
    </div>
  );
};
