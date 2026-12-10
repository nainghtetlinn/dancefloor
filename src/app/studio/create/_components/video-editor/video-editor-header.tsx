"use client";

import {
  ChevronLeft,
  Eye,
  Loader2,
  Redo2,
  Sparkles,
  Undo2,
} from "lucide-react";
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
  canUndo: boolean;
  canRedo: boolean;
  isDetectingAll: boolean;
  isModelLoading: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onDetectAll: () => void;
  onBackToUpload: () => void;
  onContinueToPreview?: () => void;
}

export function VideoEditorHeader({
  videoWidth,
  videoHeight,
  duration,
  keyPosesCount,
  pendingCount,
  canUndo,
  canRedo,
  isDetectingAll,
  isModelLoading,
  onUndo,
  onRedo,
  onDetectAll,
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

        {/* Right: History + Detect All + Next Step */}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            aria-label="Undo Key Pose edit"
          >
            <Undo2 className="size-4" />
          </Button>

          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo (Ctrl+Shift+Z)"
            aria-label="Redo Key Pose edit"
          >
            <Redo2 className="size-4" />
          </Button>

          <Button
            type="button"
            variant="outline"
            onClick={onDetectAll}
            disabled={keyPosesCount === 0 || isDetectingAll}
          >
            {isDetectingAll ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Sparkles className="size-4" />
            )}
            {pendingCount > 0 ? `Detect All (${pendingCount})` : "Detect All"}
          </Button>

          {onContinueToPreview && (
            <Button
              type="button"
              onClick={onContinueToPreview}
              disabled={
                keyPosesCount === 0 || pendingCount > 0 || isDetectingAll
              }
            >
              <Eye className="size-4" />
              Preview &amp; Publish
            </Button>
          )}
        </div>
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
