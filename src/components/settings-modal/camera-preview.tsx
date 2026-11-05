import { Camera, CameraOff, Settings } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

interface CameraPreviewProps {
  deviceId: string;
  mirror?: boolean;
}

export function CameraPreview({ deviceId, mirror = true }: CameraPreviewProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [permissionDenied, setPermissionDenied] = useState(false);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
  }, []);

  const startStream = useCallback(async () => {
    stopStream();

    if (!deviceId) return;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { deviceId: { exact: deviceId } },
        audio: false,
      });

      streamRef.current = stream;
      setPermissionDenied(false);

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch (err) {
      if (
        err instanceof DOMException &&
        (err.name === "NotAllowedError" || err.name === "PermissionDeniedError")
      ) {
        setPermissionDenied(true);
      }
    }
  }, [deviceId, stopStream]);

  // Listen to permission state changes so it recovers without needing a page refresh
  useEffect(() => {
    let permissionStatus: PermissionStatus | null = null;

    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: "camera" as PermissionName })
        .then((status) => {
          permissionStatus = status;
          status.onchange = () => {
            if (status.state === "granted") {
              setPermissionDenied(false);
              startStream();
            } else if (status.state === "denied") {
              setPermissionDenied(true);
            }
          };
        })
        .catch(() => {});
    }

    return () => {
      if (permissionStatus) {
        permissionStatus.onchange = null;
      }
    };
  }, [startStream]);

  useEffect(() => {
    startStream();

    return () => {
      stopStream();
    };
  }, [startStream, stopStream]);

  return (
    <div
      className={`relative w-full rounded-md bg-muted transition-all ${
        permissionDenied
          ? "flex min-h-[240px] flex-col items-center justify-center p-4"
          : "aspect-video overflow-hidden"
      }`}
    >
      {permissionDenied ? (
        <div className="flex w-full flex-col items-center justify-center gap-2.5 text-center">
          <div className="rounded-full bg-destructive/10 p-2 text-destructive">
            <CameraOff className="size-5" />
          </div>

          <div className="space-y-0.5">
            <h3 className="text-sm font-semibold text-foreground">
              Camera permission is required
            </h3>
            <p className="max-w-xs text-xs text-muted-foreground">
              Your camera is needed to track movement and play the game.
            </p>
          </div>

          <div className="w-full max-w-sm rounded-md border border-border/60 bg-background/60 p-3 text-left text-xs text-muted-foreground shadow-sm backdrop-blur">
            <div className="mb-1 flex items-center gap-1.5 font-medium text-foreground">
              <Settings className="size-3.5" />
              <span>How to enable:</span>
            </div>
            <ol className="list-inside list-decimal space-y-1">
              <li>
                Click the <strong>lock / site settings</strong> icon in your
                address bar.
              </li>
              <li>
                Toggle <strong>Camera</strong> to <strong>Allow</strong>.
              </li>
              <li>
                Reload the page if the preview does not start automatically.
              </li>
            </ol>
          </div>
        </div>
      ) : deviceId ? (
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
