"use client";

import { ChevronLeft, Eye, Loader2 } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatDuration } from "@/lib/utils";

interface VideoEditorHeaderProps {
  videoWidth: number;
  videoHeight: number;
  duration: number;
  keyPosesCount: number;
  pendingCount: number;
  isModelLoading: boolean;
  onBackToUpload: () => void;
  onContinueToPreview?: () => void;
}

export function VideoEditorHeader({
  videoWidth,
  videoHeight,
  duration,
  keyPosesCount,
  pendingCount,
  isModelLoading,
  onBackToUpload,
  onContinueToPreview,
}: VideoEditorHeaderProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);

  const handleBackClick = () => {
    if (keyPosesCount > 0) {
      setConfirmOpen(true);
      return;
    }
    onBackToUpload();
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Left: Back to Step 1 + Video & Key Pose badges */}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="icon"
            onClick={handleBackClick}
            title="Back to MP4 upload"
            aria-label="Back to MP4 upload"
          >
            <ChevronLeft className="size-4" />
          </Button>

          <Badge variant="secondary" className="font-mono text-xs tabular-nums">
            {videoWidth}×{videoHeight}
          </Badge>
          <Badge variant="outline" className="font-mono text-xs tabular-nums">
            {formatDuration(duration)}
          </Badge>
          <Badge variant="default" className="font-mono text-xs tabular-nums">
            {keyPosesCount} key {keyPosesCount === 1 ? "pose" : "poses"}
          </Badge>

          {isModelLoading && (
            <Badge
              variant="outline"
              className="gap-1.5 font-mono text-muted-foreground text-xs"
            >
              <Loader2 className="size-3 animate-spin" />
              Loading MoveNet...
            </Badge>
          )}
        </div>

        {/* Right: Next Step */}
        {onContinueToPreview && (
          <Button
            type="button"
            onClick={onContinueToPreview}
            disabled={keyPosesCount === 0 || pendingCount > 0}
          >
            <Eye className="size-4" />
            Preview &amp; Publish
          </Button>
        )}
      </div>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Return to video upload?</DialogTitle>
            <DialogDescription>
              Your current MP4 and {keyPosesCount} curated Key{" "}
              {keyPosesCount === 1 ? "Pose" : "Poses"} will remain loaded unless
              you replace the video file.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => {
                setConfirmOpen(false);
                onBackToUpload();
              }}
            >
              Back to Step 1
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
