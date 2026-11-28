import type { PropsWithChildren, RefObject } from "react";
import { cn } from "@/lib/utils";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { useRecordingStore } from "../../_lib/useRecordingStore";

interface Props {
  videoRef: RefObject<HTMLVideoElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  width?: number;
  height?: number;
}

export const Screen = ({
  videoRef,
  canvasRef,
  width = 640,
  height = 480,
  children,
}: Props & PropsWithChildren) => {
  const mirrorCamera = useSettingsStore((s) => s.mirrorCamera);

  const status = useRecordingStore((s) => s.status);

  const isRecording = status !== "idle";

  return (
    <div
      className={cn(
        "relative overflow-hidden",
        !isRecording && "border bg-mist-800",
      )}
    >
      <div
        style={
          isRecording
            ? {
                aspectRatio: `${width} / ${height}`,
                width: `min(100cqw, calc((100cqh) * (${width} / ${height})))`,
              }
            : { width, height }
        }
      />
      <div className="absolute inset-0 flex items-center justify-center">
        <div
          className={cn(
            "relative aspect-4/3 h-full w-auto",
            isRecording && "bg-mist-800",
          )}
        >
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={cn(
              "h-full w-full object-cover",
              mirrorCamera && "-scale-x-100",
            )}
          />
          <canvas
            ref={canvasRef}
            className="pointer-events-none absolute inset-0 h-full w-full"
          />
          {children}
        </div>
      </div>
    </div>
  );
};
