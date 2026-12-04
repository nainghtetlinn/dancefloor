"use client";

import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CardFooter } from "@/components/ui/card";
import type { KeyPose } from "@/lib/choreography";
import { cn } from "@/lib/utils";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { useRecordingStore } from "../../_lib/useRecordingStore";
import { PoseThumbnail } from "./pose-thumbnail";

interface KeyposesFooterProps {
  keyPoses: readonly KeyPose[];
  activeFrameIndex: number;
  onSelectFrame: (frameIndex: number) => void;
  onRemoveKeyPose: (frameIndex: number) => void;
}

export const KeyposesFooter = ({
  keyPoses,
  activeFrameIndex,
  onSelectFrame,
  onRemoveKeyPose,
}: KeyposesFooterProps) => {
  const threshold = useSettingsStore((s) => s.threshold);
  const storeMirrorCamera = useSettingsStore((s) => s.mirrorCamera);
  const recordedMirror = useRecordingStore((s) => s.take?.recordedMirror);
  const mirrorCamera = recordedMirror ?? storeMirrorCamera;

  return (
    <CardFooter className="flex-col items-start gap-2">
      {keyPoses.length === 0 ? (
        <div className="flex w-full flex-col items-center justify-center rounded-md border border-border/70 border-dashed px-4 py-6 text-center">
          <p className="text-muted-foreground text-xs">
            No key poses selected yet. Use the checkbox on the canvas to mark a
            frame as a key pose.
          </p>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {keyPoses.map((pose, idx) => {
            const isCurrent = pose.frameIndex === activeFrameIndex;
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
                onClick={() => onSelectFrame(pose.frameIndex)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectFrame(pose.frameIndex);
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
                  mirror={mirrorCamera}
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
                  variant="destructive"
                  size="icon-xs"
                  className="absolute bottom-1 left-1/2 hidden -translate-x-1/2 group-hover:flex"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveKeyPose(pose.frameIndex);
                  }}
                  aria-label={`Deselect key pose at frame ${pose.frameIndex + 1}`}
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
};
