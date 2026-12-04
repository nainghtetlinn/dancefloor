"use client";

import {
  CheckCircle2,
  Image as ImageIcon,
  Layers,
  Move,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { KEYPOINT_NAMES, SKELETON_EDGES } from "@/lib/skeleton-topology";
import { cn } from "@/lib/utils";
import type { Keypoints } from "@/stores/useMoveNetStore";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { type EditorTool, useEditingStore } from "../../_lib/useEditingStore";

// Normalized (0-100, 0-130) anatomical schematic coordinates (unmirrored camera view)
const SCHEMATIC_COORDS: readonly [number, number][] = [
  [50, 18], // 0: Nose
  [56, 13], // 1: Left Eye
  [44, 13], // 2: Right Eye
  [64, 16], // 3: Left Ear
  [36, 16], // 4: Right Ear
  [67, 36], // 5: Left Shoulder
  [33, 36], // 6: Right Shoulder
  [79, 56], // 7: Left Elbow
  [21, 56], // 8: Right Elbow
  [86, 76], // 9: Left Wrist
  [14, 76], // 10: Right Wrist
  [60, 72], // 11: Left Hip
  [40, 72], // 12: Right Hip
  [62, 97], // 13: Left Knee
  [38, 97], // 14: Right Knee
  [63, 120], // 15: Left Ankle
  [37, 120], // 16: Right Ankle
];

interface SkeletonInspectorProps {
  keypoints: Keypoints | null;
}

export const SkeletonInspector = ({ keypoints }: SkeletonInspectorProps) => {
  const threshold = useSettingsStore((s) => s.threshold);
  const mirrorCamera = useSettingsStore((s) => s.mirrorCamera);

  const tool = useEditingStore((s) => s.tool);
  const activeIndex = useEditingStore((s) => s.activeIndex);
  const showGhost = useEditingStore((s) => s.showGhost);
  const showSnapshot = useEditingStore((s) => s.showSnapshot);
  const setTool = useEditingStore((s) => s.setTool);
  const setActiveIndex = useEditingStore((s) => s.setActiveIndex);
  const setShowGhost = useEditingStore((s) => s.toggleGhost);
  const toggleSnapshot = useEditingStore((s) => s.toggleSnapshot);
  const removeKeypoint = useEditingStore((s) => s.removeKeypoint);

  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const projectX = (x: number) => (mirrorCamera ? 100 - x : x);
  const missingCount = keypoints
    ? keypoints.filter((kp) => kp[2] < threshold).length
    : 17;

  const backdropToggles = [
    {
      id: "show-snapshot-toggle",
      label: "Snapshot",
      title: "Show recorded Frame Snapshot backdrop behind skeleton",
      icon: ImageIcon,
      checked: showSnapshot,
      onToggle: toggleSnapshot,
    },
    {
      id: "show-prev-frame-toggle",
      label: "Prev pose",
      title: "Show previous frame ghost pose and movement vectors",
      icon: Layers,
      checked: showGhost,
      onToggle: setShowGhost,
    },
  ];

  return (
    <aside className="flex w-full max-w-sm flex-col gap-3 border border-border p-3 lg:min-w-0 lg:flex-1">
      {/* Tool Mode & Backdrop Toggles Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-border border-b pb-2">
        <ToggleGroup
          variant="outline"
          aria-label="Keypoint edit mode"
          value={[tool]}
          onValueChange={(val) => val[0] && setTool(val[0] as EditorTool)}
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

        <div className="flex flex-wrap items-center gap-3">
          {backdropToggles.map(
            ({ id, label, title, icon: Icon, checked, onToggle }) => (
              <div key={id} className="flex items-center gap-1.5" title={title}>
                <Label
                  htmlFor={id}
                  className="flex cursor-pointer items-center gap-1 font-medium text-[11px] text-muted-foreground"
                >
                  <Icon className="size-3.5" />
                  {label}
                </Label>
                <Switch
                  id={id}
                  checked={checked}
                  onCheckedChange={onToggle}
                  className="origin-right scale-75 cursor-pointer"
                />
              </div>
            ),
          )}
        </div>
      </div>

      {/* Status Banner */}
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between text-[11px]">
          {missingCount === 0 ? (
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
              : activeIndex !== null && KEYPOINT_NAMES[activeIndex]}
          </span>
        </div>

        {/* Interactive SVG Diagram */}
        <div className="relative flex flex-col items-center justify-center rounded-md border border-border/60 bg-background p-2">
          {/* Orientation Side Labels */}
          <div className="pointer-events-none absolute top-2 right-3 left-3 flex justify-between font-mono text-[10px] text-muted-foreground/60 uppercase">
            <span>{mirrorCamera ? "Left (L)" : "Right (R)"}</span>
            <span>{mirrorCamera ? "Right (R)" : "Left (L)"}</span>
          </div>

          <svg
            viewBox="0 0 100 132"
            className="h-[290px] w-full max-w-[240px] select-none overflow-visible"
          >
            {/* Head silhouette guide */}
            <circle
              cx={50}
              cy={16}
              r={12}
              className="fill-neutral-900/60 stroke-neutral-800"
              strokeWidth={0.9}
            />

            {/* Skeleton Bones */}
            {SKELETON_EDGES.map(([a, b]) => {
              const [ax, ay] = SCHEMATIC_COORDS[a];
              const [bx, by] = SCHEMATIC_COORDS[b];
              const validA = (keypoints?.[a]?.[2] ?? 0) >= threshold;
              const validB = (keypoints?.[b]?.[2] ?? 0) >= threshold;
              const bothValid = validA && validB;

              return (
                <line
                  key={`${a}-${b}`}
                  x1={projectX(ax)}
                  y1={ay}
                  x2={projectX(bx)}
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

            {/* Keypoint Nodes */}
            {SCHEMATIC_COORDS.map(([sx, sy], i) => {
              const score = keypoints?.[i]?.[2] ?? 0;
              const isValid = score >= threshold;
              const isActive = activeIndex === i;
              const isHovered = hoveredIdx === i;
              const disabled = !keypoints || (tool === "remove" && !isValid);

              return (
                <g
                  key={KEYPOINT_NAMES[i]}
                  role="button"
                  tabIndex={disabled ? -1 : 0}
                  aria-label={`${KEYPOINT_NAMES[i]} (${isValid ? "valid" : "missing"})`}
                  aria-disabled={disabled}
                  className={cn(
                    "outline-none",
                    disabled
                      ? "cursor-not-allowed opacity-50"
                      : "cursor-pointer",
                  )}
                  onMouseEnter={() => setHoveredIdx(i)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  onClick={() => {
                    if (disabled) return;
                    if (tool === "remove") {
                      removeKeypoint(i, threshold);
                    } else {
                      setActiveIndex(isActive ? null : i);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (!disabled && (e.key === "Enter" || e.key === " ")) {
                      e.preventDefault();
                      if (tool === "remove") {
                        removeKeypoint(i, threshold);
                      } else {
                        setActiveIndex(isActive ? null : i);
                      }
                    }
                  }}
                >
                  {/* Generous invisible touch target */}
                  <circle
                    cx={projectX(sx)}
                    cy={sy}
                    r={6.5}
                    fill="transparent"
                  />

                  {/* Outer halo on active/hover */}
                  {(isActive || (isHovered && !disabled)) && (
                    <circle
                      cx={projectX(sx)}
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

                  {/* Main Node Point */}
                  <circle
                    cx={projectX(sx)}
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

          {/* Legend */}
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
      </div>
    </aside>
  );
};
