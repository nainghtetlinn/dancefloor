"use client";

import { Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CardFooter } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { useSettingsStore } from "@/stores/useSettingsStore";
import type { EditorKeyPose } from "../../_lib/useVideoTrackStore";
import { PoseThumbnail } from "./pose-thumbnail";

interface VideoKeyposesFooterProps {
  keyPoses: readonly EditorKeyPose[];
  selectedPoseId: string | null;
  detectingPoseIds: readonly string[];
  videoWidth: number;
  videoHeight: number;
  onSelectKeyPose: (pose: EditorKeyPose) => void;
  onRemoveKeyPose: (id: string) => void;
}

export function VideoKeyposesFooter({
  keyPoses,
  selectedPoseId,
  detectingPoseIds,
  videoWidth,
  videoHeight,
  onSelectKeyPose,
  onRemoveKeyPose,
}: VideoKeyposesFooterProps) {
  const threshold = useSettingsStore((s) => s.threshold);
  const aspectRatio =
    videoWidth > 0 && videoHeight > 0 ? videoWidth / videoHeight : 4 / 3;
  const thumbHeight = 96;
  const thumbWidth = Math.max(
    64,
    Math.min(172, Math.round(thumbHeight * aspectRatio)),
  );

  return (
    <CardFooter className="flex-col items-start gap-2 border-border/60 border-t pt-4">
      {keyPoses.length === 0 ? (
        <div className="flex w-full flex-col items-center justify-center rounded-md border border-border/70 border-dashed px-4 py-6 text-center">
          <p className="text-muted-foreground text-xs">
            No Key Poses added yet. Scrub or play the video and select
            &ldquo;Key Pose&rdquo; on the video to mark a frame.
          </p>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {keyPoses.map((pose, idx) => {
            const isSelected = pose.id === selectedPoseId;
            const isDetecting = detectingPoseIds.includes(pose.id);
            return (
              <div
                key={pose.id}
                role="button"
                tabIndex={0}
                className={cn(
                  "group relative flex cursor-pointer flex-col items-center rounded-lg border p-1.5 transition-all",
                  isSelected
                    ? "border-primary bg-primary/10 shadow-sm ring-2 ring-primary/40"
                    : "border-border bg-card hover:border-primary/60 hover:shadow-xs",
                )}
                onClick={() => onSelectKeyPose(pose)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectKeyPose(pose);
                  }
                }}
                title={`Jump to Key Pose P${idx + 1} at ${pose.timestamp.toFixed(2)}s`}
              >
                <span className="absolute top-1.5 left-1.5 z-10 rounded bg-black/80 px-1 py-0.5 font-bold font-mono text-[9px] text-white shadow">
                  P{idx + 1}
                </span>

                {pose.keypoints ? (
                  <PoseThumbnail
                    keypoints={pose.keypoints}
                    width={thumbWidth}
                    height={thumbHeight}
                    threshold={threshold}
                  />
                ) : (
                  <div
                    className="flex items-center justify-center bg-neutral-950 font-mono text-[10px] text-muted-foreground"
                    style={{ width: thumbWidth, height: thumbHeight }}
                  >
                    {isDetecting ? (
                      <Loader2 className="size-4 animate-spin text-primary" />
                    ) : (
                      "Pending"
                    )}
                  </div>
                )}

                <div className="mt-1 flex w-full items-center justify-between px-0.5">
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {pose.timestamp.toFixed(2)}s
                  </span>
                  {isDetecting && pose.keypoints && (
                    <Loader2 className="size-3 animate-spin text-primary" />
                  )}
                </div>

                <Button
                  type="button"
                  variant="destructive"
                  size="icon-xs"
                  className="absolute bottom-1 left-1/2 hidden -translate-x-1/2 group-hover:flex"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveKeyPose(pose.id);
                  }}
                  aria-label={`Delete Key Pose P${idx + 1} at ${pose.timestamp.toFixed(2)}s`}
                >
                  <Trash2 className="size-3" />
                </Button>
              </div>
            );
          })}
        </div>
      )}
    </CardFooter>
  );
}
