"use client";

import {
  AlertCircle,
  ArrowRight,
  Film,
  Loader2,
  Trash2,
  Upload,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import Dropzone, { type FileRejection } from "react-dropzone";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn, formatDuration } from "@/lib/utils";
import { useVideoTrackStore } from "../../_lib/useVideoTrackStore";
import { probeLocalVideoFile } from "../../_lib/video-upload";

interface VideoUploadStepProps {
  onContinue?: () => void;
}

export function VideoUploadStep({ onContinue }: VideoUploadStepProps) {
  const videoFile = useVideoTrackStore((s) => s.videoFile);
  const videoUrl = useVideoTrackStore((s) => s.videoUrl);
  const duration = useVideoTrackStore((s) => s.duration);
  const videoWidth = useVideoTrackStore((s) => s.videoWidth);
  const videoHeight = useVideoTrackStore((s) => s.videoHeight);
  const setVideo = useVideoTrackStore((s) => s.setVideo);
  const clearVideo = useVideoTrackStore((s) => s.clearVideo);

  const [isProbing, setIsProbing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const probeRequestIdRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      probeRequestIdRef.current += 1;
    };
  }, []);

  const handleAcceptedFiles = async (acceptedFiles: File[]) => {
    const file = acceptedFiles[0];
    if (!file) return;

    const requestId = ++probeRequestIdRef.current;
    setErrorMessage(null);
    setIsProbing(true);

    const probeResult = await probeLocalVideoFile(file);

    if (!mountedRef.current || probeRequestIdRef.current !== requestId) {
      if (probeResult.ok) {
        URL.revokeObjectURL(probeResult.objectUrl);
      }
      return;
    }

    setIsProbing(false);

    if (!probeResult.ok) {
      setErrorMessage(probeResult.error);
      return;
    }

    setVideo({
      file,
      objectUrl: probeResult.objectUrl,
      duration: probeResult.duration,
      width: probeResult.width,
      height: probeResult.height,
    });
  };

  const handleRejectedFiles = (rejections: FileRejection[]) => {
    const firstError = rejections[0]?.errors[0]?.message;
    setErrorMessage(
      firstError || "Only playable .mp4 video files are supported.",
    );
  };

  const handleClear = () => {
    setErrorMessage(null);
    clearVideo();
  };

  return (
    <Card className="w-full max-w-xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Film className="size-5 text-primary" />
          Upload Green-Screen MP4
        </CardTitle>
        <CardDescription>
          Select a local .mp4 dance video. It stays in your browser while you
          select and edit Key Poses—nothing is uploaded until Step 3.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {errorMessage && (
          <Alert variant="destructive">
            <AlertCircle className="size-4" />
            <AlertTitle>Invalid video file</AlertTitle>
            <AlertDescription>{errorMessage}</AlertDescription>
          </Alert>
        )}

        {videoUrl && videoFile ? (
          <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-medium text-sm">{videoFile.name}</p>
                <p className="text-muted-foreground text-xs">
                  {(videoFile.size / (1024 * 1024)).toFixed(2)} MB
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <Badge
                  variant="secondary"
                  className="font-mono text-xs tabular-nums"
                >
                  {videoWidth}×{videoHeight}
                </Badge>
                <Badge
                  variant="outline"
                  className="font-mono text-xs tabular-nums"
                >
                  {formatDuration(duration)}
                </Badge>
              </div>
            </div>

            <div className="flex justify-center overflow-hidden rounded-lg border border-border/60 bg-black">
              {/* biome-ignore lint/a11y/useMediaCaption: Local green-screen dance video preview before authoring */}
              <video
                src={videoUrl}
                controls
                playsInline
                className="max-h-72 w-auto max-w-full"
              />
            </div>
          </div>
        ) : (
          <Dropzone
            accept={{ "video/mp4": [".mp4"] }}
            multiple={false}
            disabled={isProbing}
            onDropAccepted={(files) => void handleAcceptedFiles(files)}
            onDropRejected={handleRejectedFiles}
          >
            {({ getRootProps, getInputProps, isDragActive }) => (
              <div {...getRootProps()}>
                <input
                  {...getInputProps()}
                  aria-label="Select MP4 video file"
                />
                <div
                  className={cn(
                    "flex h-48 w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-primary/70 border-dashed bg-background px-4 text-center transition-colors",
                    isDragActive && "border-primary bg-primary/15",
                    isProbing && "cursor-wait opacity-70",
                  )}
                >
                  {isProbing ? (
                    <>
                      <Loader2 className="size-8 animate-spin text-primary" />
                      <p className="font-medium text-sm">
                        Reading MP4 metadata...
                      </p>
                    </>
                  ) : (
                    <>
                      <Upload className="size-9 text-primary" />
                      <p className="font-semibold text-sm">
                        Drag &amp; drop your green-screen .mp4 here
                      </p>
                      <p className="text-muted-foreground text-xs">
                        or click to browse local .mp4 files
                      </p>
                    </>
                  )}
                </div>
              </div>
            )}
          </Dropzone>
        )}
      </CardContent>

      {videoUrl && (
        <CardFooter className="flex justify-between gap-2">
          <Button type="button" variant="outline" onClick={handleClear}>
            <Trash2 className="size-4" />
            Replace Video
          </Button>
          {onContinue && (
            <Button type="button" onClick={onContinue}>
              Select &amp; Edit Key Poses
              <ArrowRight className="size-4" />
            </Button>
          )}
        </CardFooter>
      )}
    </Card>
  );
}
