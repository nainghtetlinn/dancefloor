import { Camera } from "lucide-react";
import { useEffect, useRef } from "react";

interface CameraPreviewProps {
  deviceId: string;
  mirror?: boolean;
}

export function CameraPreview({ deviceId, mirror = true }: CameraPreviewProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function start() {
      // Stop any existing stream
      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) track.stop();
      }

      if (!deviceId) return;

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { deviceId: { exact: deviceId } },
          audio: false,
        });
        if (cancelled) {
          for (const track of stream.getTracks()) track.stop();
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch {
        // Camera access denied or device unavailable
      }
    }

    start();

    return () => {
      cancelled = true;
      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) track.stop();
        streamRef.current = null;
      }
    };
  }, [deviceId]);

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-md bg-muted">
      {deviceId ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`size-full object-cover ${mirror ? "-scale-x-100" : ""}`}
        />
      ) : (
        <div className="flex size-full items-center justify-center text-muted-foreground">
          <Camera className="size-8 opacity-40" />
        </div>
      )}
    </div>
  );
}
