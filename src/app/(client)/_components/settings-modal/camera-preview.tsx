import { Camera, CameraOff, RefreshCw, Settings } from "lucide-react";
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";

interface CameraPreviewProps {
  deviceId: string | null;
  mirror?: boolean;
  videoRef?: RefObject<HTMLVideoElement | null>;
  onStreamChange?: (stream: MediaStream | null) => void;
  onVideoLoadedMetadata?: (video: HTMLVideoElement) => void;
  overlay?: ReactNode;
}

export function CameraPreview({
  deviceId,
  mirror = true,
  videoRef: externalVideoRef,
  onStreamChange,
  onVideoLoadedMetadata,
  overlay,
}: CameraPreviewProps) {
  const internalVideoRef = useRef<HTMLVideoElement>(null);
  const videoRef = externalVideoRef ?? internalVideoRef;
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [retryBlocked, setRetryBlocked] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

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
              setRetryBlocked(false);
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

    // Retry counter triggers a fresh getUserMedia request when the user clicks "Request Permission"
    void retryCount;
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
  }, [deviceId, permissionDenied, retryCount]);

  const handleRequestPermission = async () => {
    setIsRetrying(true);
    setRetryBlocked(false);

    try {
      // Call getUserMedia directly inside the click handler to preserve user gesture
      const probeStream = await navigator.mediaDevices.getUserMedia({
        video: deviceId
          ? { deviceId: { exact: deviceId }, aspectRatio: { ideal: 4 / 3 } }
          : { aspectRatio: { ideal: 4 / 3 } },
        audio: false,
      });
      for (const track of probeStream.getTracks()) {
        track.stop();
      }
      setPermissionDenied(false);
      setRetryCount((count) => count + 1);
    } catch (err) {
      if (
        err instanceof DOMException &&
        (err.name === "NotAllowedError" || err.name === "PermissionDeniedError")
      ) {
        setPermissionDenied(true);
        setRetryBlocked(true);
      } else {
        setPermissionDenied(false);
        setRetryCount((count) => count + 1);
      }
    } finally {
      setIsRetrying(false);
    }
  };

  const onStreamChangeRef = useRef(onStreamChange);
  onStreamChangeRef.current = onStreamChange;

  // Attach or clear the video element's stream
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
    }
    onStreamChangeRef.current?.(stream);
  }, [stream, videoRef]);

  const isStreamActive = stream !== null;

  return (
    <div
      className={`relative aspect-[4/3] w-full rounded-md bg-muted transition-all`}
    >
      {permissionDenied ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2.5 text-center">
          <div className="rounded-full bg-destructive/10 p-2 text-destructive">
            <CameraOff className="size-5" />
          </div>

          <div className="space-y-0.5">
            <h3 className="font-semibold text-foreground text-sm">
              Camera permission is required
            </h3>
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

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isRetrying}
            onClick={handleRequestPermission}
          >
            <RefreshCw
              data-icon="inline-start"
              className={isRetrying ? "animate-spin" : undefined}
            />
            {isRetrying ? "Checking..." : "Request Permission"}
          </Button>
          {retryBlocked && (
            <p className="max-w-xs text-destructive text-xs">
              Camera access is still blocked by your browser. Enable it in site
              settings above, then try again.
            </p>
          )}
        </div>
      ) : (
        <>
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            onLoadedMetadata={(e) => onVideoLoadedMetadata?.(e.currentTarget)}
            className={`size-full object-cover ${mirror ? "-scale-x-100" : ""} ${
              isStreamActive ? "opacity-100" : "opacity-0"
            }`}
          />
          {overlay}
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
