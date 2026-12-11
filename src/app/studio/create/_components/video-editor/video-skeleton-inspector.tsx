"use client";

import { CheckCircle2, Layers, Move, Trash2 } from "lucide-react";
import { useState } from "react";
import { CueSkeletonSvg } from "@/components/cue-lane";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  getMirroredKeypointIndex,
  KEYPOINT_NAMES,
  SKELETON_EDGES,
} from "@/lib/skeleton-topology";
import { cn } from "@/lib/utils";
import { useSettingsStore } from "@/stores/useSettingsStore";
import {
  type EditorKeyPose,
  useVideoTrackStore,
  type VideoEditorTool,
} from "../../_lib/useVideoTrackStore";

// Normalized (0-100, 0-130) anatomical schematic coordinates (Left on physical left, Right on physical right)
const SCHEMATIC_COORDS: readonly [number, number][] = [
  [50, 18], // 0: Nose
  [44, 13], // 1: Left Eye
  [56, 13], // 2: Right Eye
  [36, 16], // 3: Left Ear
  [64, 16], // 4: Right Ear
  [33, 36], // 5: Left Shoulder
  [67, 36], // 6: Right Shoulder
  [21, 56], // 7: Left Elbow
  [79, 56], // 8: Right Elbow
  [14, 76], // 9: Left Wrist
  [86, 76], // 10: Right Wrist
  [40, 72], // 11: Left Hip
  [60, 72], // 12: Right Hip
  [38, 97], // 13: Left Knee
  [62, 97], // 14: Right Knee
  [37, 120], // 15: Left Ankle
  [63, 120], // 16: Right Ankle
];

interface VideoSkeletonInspectorProps {
  selectedPose: EditorKeyPose | null;
}

export function VideoSkeletonInspector({
  selectedPose,
}: VideoSkeletonInspectorProps) {
  const threshold = useSettingsStore((s) => s.threshold);

  const tool = useVideoTrackStore((s) => s.tool);
  const activeKeypointIndex = useVideoTrackStore((s) => s.activeKeypointIndex);
  const showGhost = useVideoTrackStore((s) => s.showGhost);
  const videoWidth = useVideoTrackStore((s) => s.videoWidth);
  const videoHeight = useVideoTrackStore((s) => s.videoHeight);
  const setTool = useVideoTrackStore((s) => s.setTool);
  const setActiveKeypointIndex = useVideoTrackStore(
    (s) => s.setActiveKeypointIndex,
  );
  const toggleGhost = useVideoTrackStore((s) => s.toggleGhost);
  const removeKeypoint = useVideoTrackStore((s) => s.removeKeypoint);

  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const keypoints = selectedPose?.keypoints ?? null;
  const videoAspectRatio =
    videoWidth > 0 && videoHeight > 0 ? videoWidth / videoHeight : undefined;
  const hasVisibleCueKeypoints =
    keypoints !== null &&
    ((keypoints[0]?.[2] ?? 0) >= threshold ||
      keypoints
        .slice(5)
        .some((kp) => Number.isFinite(kp[2]) && kp[2] >= threshold));

  // Unmirrored video view: viewer-left of schematic corresponds to anatomical Right
  const resolveTargetIndex = (slotIdx: number) =>
    getMirroredKeypointIndex(slotIdx);

  const missingCount = keypoints
    ? keypoints.filter((kp) => kp[2] < threshold).length
    : KEYPOINT_NAMES.length;

  const handleSelectJoint = (targetIdx: number) => {
    if (!selectedPose) return;
    if (tool === "remove") {
      removeKeypoint(targetIdx, threshold);
    } else {
      setActiveKeypointIndex(
        activeKeypointIndex === targetIdx ? null : targetIdx,
      );
    }
  };

  return (
    <aside className="flex w-full max-w-sm flex-col gap-3 rounded-lg border border-border p-3 lg:w-80 lg:shrink-0">
      {/* Tool Mode & Ghost Pose Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-border border-b pb-2">
        <ToggleGroup
          variant="outline"
          aria-label="Keypoint edit mode"
          value={[tool]}
          onValueChange={(val) => val[0] && setTool(val[0] as VideoEditorTool)}
        >
          <ToggleGroupItem value="drag">
            <Move className="size-4" />
            Drag
          </ToggleGroupItem>
          <ToggleGroupItem
            value="remove"
            className="focus-visible:border-destructive/40 focus-visible:ring-destructive/20 data-[pressed]:border-destructive/40 data-[pressed]:bg-destructive/10 data-[pressed]:text-destructive hover:data-[pressed]:bg-destructive/20 dark:data-[pressed]:bg-destructive/20 dark:focus-visible:ring-destructive/40 dark:hover:data-[pressed]:bg-destructive/30"
          >
            <Trash2 className="size-4" />
            Remove
          </ToggleGroupItem>
        </ToggleGroup>

        <div
          className="flex items-center gap-1.5"
          title="Show previous Key Pose ghost overlay and movement vectors"
        >
          <Label
            htmlFor="video-prev-pose-toggle"
            className="flex cursor-pointer items-center gap-1 font-medium text-[11px] text-muted-foreground"
          >
            <Layers className="size-3.5" />
            Prev pose
          </Label>
          <Switch
            id="video-prev-pose-toggle"
            checked={showGhost}
            onCheckedChange={toggleGhost}
            className="origin-right scale-75 cursor-pointer"
          />
        </div>
      </div>

      {/* Status Banner */}
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between text-[11px]">
          {!selectedPose ? (
            <span className="text-muted-foreground">No Key Pose selected</span>
          ) : !keypoints ? (
            <span className="font-medium text-amber-400">
              Pending MoveNet detection
            </span>
          ) : missingCount === 0 ? (
            <span className="flex items-center gap-1.5 font-medium text-emerald-400">
              <CheckCircle2 className="size-3.5 shrink-0" />
              All 17 keypoints valid
            </span>
          ) : (
            <span className="font-medium text-orange-400">
              {missingCount} keypoint{missingCount > 1 ? "s" : ""} below
              threshold
            </span>
          )}
          <span className="text-[10px] text-muted-foreground">
            {hoveredIdx !== null
              ? KEYPOINT_NAMES[hoveredIdx]
              : activeKeypointIndex !== null &&
                KEYPOINT_NAMES[activeKeypointIndex]}
          </span>
        </div>

        {/* Interactive Unmirrored SVG Diagram */}
        <div className="relative flex flex-col items-center justify-center rounded-md border border-border/60 bg-background p-2">
          <div className="pointer-events-none absolute top-2 right-3 left-3 flex justify-between font-mono text-[10px] text-muted-foreground/60 uppercase">
            <span>Right (R)</span>
            <span>Left (L)</span>
          </div>

          <svg
            viewBox="0 0 100 132"
            className={cn(
              "w-full max-w-[220px] select-none overflow-visible",
              selectedPose ? "h-[195px]" : "h-[260px]",
            )}
          >
            <circle
              cx={50}
              cy={16}
              r={12}
              className="fill-neutral-900/60 stroke-neutral-800"
              strokeWidth={0.9}
            />

            {SKELETON_EDGES.map(([a, b]) => {
              const [ax, ay] = SCHEMATIC_COORDS[a];
              const [bx, by] = SCHEMATIC_COORDS[b];
              const targetA = resolveTargetIndex(a);
              const targetB = resolveTargetIndex(b);
              const validA = (keypoints?.[targetA]?.[2] ?? 0) >= threshold;
              const validB = (keypoints?.[targetB]?.[2] ?? 0) >= threshold;
              const bothValid = validA && validB;

              return (
                <line
                  key={`${a}-${b}`}
                  x1={ax}
                  y1={ay}
                  x2={bx}
                  y2={by}
                  strokeWidth={bothValid ? 1.6 : 1.1}
                  strokeDasharray={bothValid ? undefined : "2 2"}
                  className={cn(
                    "transition-colors",
                    bothValid ? "stroke-emerald-500/45" : "stroke-neutral-700",
                  )}
                />
              );
            })}

            {SCHEMATIC_COORDS.map(([sx, sy], slotIdx) => {
              const targetIdx = resolveTargetIndex(slotIdx);
              const targetName = KEYPOINT_NAMES[targetIdx];
              const score = keypoints?.[targetIdx]?.[2] ?? 0;
              const isValid = score >= threshold;
              const isActive = activeKeypointIndex === targetIdx;
              const isHovered = hoveredIdx === targetIdx;
              const disabled = !selectedPose || (tool === "remove" && !isValid);

              return (
                <g
                  key={KEYPOINT_NAMES[slotIdx]}
                  role="button"
                  tabIndex={disabled ? -1 : 0}
                  aria-label={`${targetName} (${isValid ? "valid" : "missing"})`}
                  aria-disabled={disabled}
                  className={cn(
                    "outline-none",
                    disabled
                      ? "cursor-not-allowed opacity-50"
                      : "cursor-pointer",
                  )}
                  onMouseEnter={() => setHoveredIdx(targetIdx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  onClick={() => {
                    if (disabled) return;
                    handleSelectJoint(targetIdx);
                  }}
                  onKeyDown={(e) => {
                    if (!disabled && (e.key === "Enter" || e.key === " ")) {
                      e.preventDefault();
                      handleSelectJoint(targetIdx);
                    }
                  }}
                >
                  <circle cx={sx} cy={sy} r={6.5} fill="transparent" />

                  {(isActive || (isHovered && !disabled)) && (
                    <circle
                      cx={sx}
                      cy={sy}
                      r={5.5}
                      className={cn(
                        "animate-pulse fill-none stroke-[1.2]",
                        tool === "remove"
                          ? "stroke-destructive"
                          : isActive
                            ? "stroke-primary"
                            : "stroke-neutral-300",
                      )}
                    />
                  )}

                  <circle
                    cx={sx}
                    cy={sy}
                    r={isActive ? 3.6 : 2.8}
                    className={cn(
                      "transition-all",
                      isValid
                        ? isActive
                          ? "fill-primary stroke-1 stroke-background"
                          : "fill-emerald-400 stroke-[0.8] stroke-neutral-900"
                        : isActive
                          ? "fill-primary/60 stroke-dashed stroke-primary"
                          : "fill-neutral-800 stroke-[0.8] stroke-neutral-600",
                    )}
                  />
                </g>
              );
            })}
          </svg>

          <div className="mt-2 flex items-center justify-center gap-3 border-border/40 border-t pt-1.5 font-mono text-[9px] text-muted-foreground">
            <span className="flex items-center gap-1">
              <span className="size-1.5 rounded-full bg-emerald-400" />
              Detected
            </span>
            <span className="flex items-center gap-1">
              <span className="size-1.5 rounded-full bg-neutral-700" />
              Missing
            </span>
            <span className="flex items-center gap-1">
              <span className="size-1.5 rounded-full bg-primary" />
              Active
            </span>
          </div>
        </div>

        {selectedPose && (
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-muted-foreground">
                Player Cue Preview
              </span>
              <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                {selectedPose.timestamp.toFixed(2)}s
              </span>
            </div>

            <div className="relative flex h-44 items-center justify-center overflow-hidden rounded-md border border-border/60 bg-[#090915] px-3 py-2">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-4 bottom-2 h-0.5 rounded-full bg-gradient-to-r from-cyan-300/60 via-cyan-300 to-fuchsia-400/70 shadow-[0_0_12px_rgba(34,211,238,0.45)]"
              />
              {!keypoints ? (
                <span className="font-mono text-[10px] text-muted-foreground">
                  Pending MoveNet detection
                </span>
              ) : !hasVisibleCueKeypoints ? (
                <span className="font-mono text-[10px] text-muted-foreground">
                  No cue keypoints ≥ {threshold.toFixed(2)}
                </span>
              ) : (
                <CueSkeletonSvg
                  keypoints={keypoints}
                  videoAspectRatio={videoAspectRatio}
                  threshold={threshold}
                  className="relative z-10 block h-36 w-auto max-w-full overflow-visible"
                />
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
