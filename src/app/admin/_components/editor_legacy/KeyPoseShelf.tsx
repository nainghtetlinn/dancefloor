"use client";

import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { KeyPose } from "../../lib/useRecordingStore";
import { PoseThumbnail } from "./PoseThumbnail";

export interface KeyPoseShelfProps {
  keyPoses: KeyPose[];
  currentFrameIndex: number;
  threshold: number;
  mirror: boolean;
  onSeek: (frameIndex: number) => void;
  onRemove: (frameIndex: number) => void;
}

export function KeyPoseShelf({
  keyPoses,
  currentFrameIndex,
  threshold,
  mirror,
  onSeek,
  onRemove,
}: KeyPoseShelfProps) {
  if (keyPoses.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-md border border-border/70 border-dashed px-4 py-6 text-center">
        <p className="text-muted-foreground text-xs">
          No key poses selected yet. Use the checkbox on the canvas to mark a
          frame as a key pose.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap gap-2">
      {keyPoses.map((pose, idx) => {
        const isCurrent = pose.frameIndex === currentFrameIndex;
        return (
          <div
            key={pose.frameIndex}
            role="button"
            tabIndex={0}
            className={cn(
              "group relative flex cursor-pointer flex-col items-center rounded-lg border p-1.5 transition-all",
              isCurrent
                ? "border-primary bg-primary/10 shadow-sm ring-2 ring-primary/40"
                : "border-border bg-card hover:border-primary/60 hover:shadow-xs",
            )}
            onClick={() => onSeek(pose.frameIndex)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSeek(pose.frameIndex);
              }
            }}
            title={`Go to key pose P${idx + 1} at ${pose.audioTimestamp.toFixed(2)}s`}
          >
            <span className="absolute top-1.5 left-1.5 z-10 rounded bg-black/80 px-1 py-0.5 font-bold font-mono text-[9px] text-white shadow">
              P{idx + 1}
            </span>
            <PoseThumbnail
              keypoints={pose.keypoints}
              width={96}
              height={72}
              threshold={threshold}
              mirror={mirror}
            />
            <div className="mt-1 flex w-full items-center justify-between px-0.5">
              <span className="font-mono text-[10px] text-muted-foreground">
                {pose.audioTimestamp.toFixed(2)}s
              </span>
              <span className="font-mono text-[9px] text-muted-foreground/70">
                F{pose.frameIndex + 1}
              </span>
            </div>

            {/* Remove button — appears on hover */}
            <Button
              variant={"destructive"}
              size={"icon-xs"}
              className="absolute bottom-1 left-1/2 hidden -translate-x-1/2 group-hover:flex"
              onClick={(e) => {
                e.stopPropagation();
                onRemove(pose.frameIndex);
              }}
              aria-label="Remove key pose"
            >
              <Trash2 className="size-3" />
            </Button>
          </div>
        );
      })}
    </div>
  );
}
