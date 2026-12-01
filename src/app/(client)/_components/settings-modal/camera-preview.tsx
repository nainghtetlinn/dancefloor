import { Camera, CameraOff, Settings } from "lucide-react";
import { useEffect, useRef, useState } from "react";

interface CameraPreviewProps {
  deviceId: string | null;
  mirror?: boolean;
}

export function CameraPreview({ deviceId, mirror = true }: CameraPreviewProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [permissionDenied, setPermissionDenied] = useState(false);

  // Listen to permission state changes so it recovers without a page refresh
  useEffect(() => {
    let permissionStatus: PermissionStatus | null = null;
    let isMounted = true;

    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: "camera" as PermissionName })
        .then((status) => {
          if (!isMounted) return;
          permissionStatus = status;
          status.onchange = () => {
            if (!isMounted) return;
            if (status.state === "granted") {
              setPermissionDenied(false);
            } else if (status.state === "denied") {
              setPermissionDenied(true);
            }
          };
        })
        .catch(() => {});
    }

    return () => {
      isMounted = false;
      if (permissionStatus) {
        permissionStatus.onchange = null;
      }
    };
  }, []);

  // Open and clean up the camera stream
  useEffect(() => {
    if (permissionDenied) {
      setStream(null);
      return;
    }

    let cancelled = false;
    let activeStream: MediaStream | null = null;

    async function openCamera() {
      try {
        const mediaStream = await navigator.mediaDevices.getUserMedia({
          video: deviceId
            ? { deviceId: { exact: deviceId }, aspectRatio: { ideal: 4 / 3 } }
            : { aspectRatio: { ideal: 4 / 3 } },
          audio: false,
        });

        // Stop tracks immediately if unmounted or dependencies changed while awaiting
        if (cancelled) {
          for (const track of mediaStream.getTracks()) {
            track.stop();
          }
          return;
        }

        activeStream = mediaStream;
        setStream(mediaStream);
      } catch (err) {
        if (cancelled) return;

        if (
          err instanceof DOMException &&
          (err.name === "NotAllowedError" ||
            err.name === "PermissionDeniedError")
        ) {
          setPermissionDenied(true);
        }
      }
    }

    openCamera();

    return () => {
      cancelled = true;
      if (activeStream) {
        for (const track of activeStream.getTracks()) {
          track.stop();
        }
      }
      setStream(null);
    };
  }, [deviceId, permissionDenied]);

  // Attach or clear the video element's stream
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
    }
  }, [stream]);

  const isStreamActive = stream !== null;

  return (
    <div
      className={`relative w-full rounded-md bg-muted transition-all ${
        permissionDenied
          ? "flex min-h-[240px] flex-col items-center justify-center p-4"
          : "aspect-[4/3] overflow-hidden"
      }`}
    >
      {permissionDenied ? (
        <div className="flex w-full flex-col items-center justify-center gap-2.5 text-center">
          <div className="rounded-full bg-destructive/10 p-2 text-destructive">
            <CameraOff className="size-5" />
          </div>

          <div className="space-y-0.5">
            <h3 className="font-semibold text-foreground text-sm">
              Camera permission is required
            </h3>
            <p className="max-w-xs text-muted-foreground text-xs">
              Your camera is needed to track movement and play the game.
            </p>
          </div>

          <div className="w-full max-w-sm rounded-md border border-border/60 bg-background/60 p-3 text-left text-muted-foreground text-xs shadow-sm backdrop-blur">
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
      ) : (
        <>
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`size-full object-cover ${mirror ? "-scale-x-100" : ""} ${
              isStreamActive ? "opacity-100" : "opacity-0"
            }`}
          />
          {!isStreamActive && (
            <div className="absolute inset-0 flex size-full items-center justify-center text-muted-foreground">
              <Camera className="size-8 opacity-40" />
            </div>
          )}
        </>
      )}
    </div>
  );
}
