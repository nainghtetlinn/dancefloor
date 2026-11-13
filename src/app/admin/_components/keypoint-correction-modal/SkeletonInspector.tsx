"use client";

import { CheckCircle2 } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import type { Keypoints } from "@/stores/useMoveNetStore";
import {
  type EditorTool,
  KEYPOINT_NAMES,
  SCHEMATIC_COORDS,
  SKELETON_EDGES,
} from "./constants";

export interface SkeletonInspectorProps {
  keypoints: Keypoints;
  threshold: number;
  mirror: boolean;
  tool: EditorTool;
  activeIndex: number | null;
  onSelectKeypoint: (index: number | null) => void;
  onKeypointRemove: (index: number) => void;
}

export function SkeletonInspector({
  keypoints,
  threshold,
  mirror,
  tool,
  activeIndex,
  onSelectKeypoint,
  onKeypointRemove,
}: SkeletonInspectorProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const projectX = (x: number) => (mirror ? 100 - x : x);
  const missingCount = keypoints.filter((kp) => kp[2] < threshold).length;

  return (
    <div className="flex flex-col gap-2.5">
      {/* Status Banner */}
      <div className="flex items-center justify-between text-[11px]">
        {missingCount === 0 ? (
          <span className="flex items-center gap-1.5 font-medium text-emerald-400">
            <CheckCircle2 className="size-3.5 shrink-0" />
            All 17 keypoints valid
          </span>
        ) : (
          <span className="font-medium text-orange-400">
            {missingCount} keypoint{missingCount > 1 ? "s" : ""} below threshold
          </span>
        )}
        <span className="text-[10px] text-muted-foreground">
          {hoveredIdx
            ? KEYPOINT_NAMES[hoveredIdx]
            : activeIndex && KEYPOINT_NAMES[activeIndex]}
        </span>
      </div>

      {/* Interactive SVG Diagram */}
      <div className="relative flex flex-col items-center justify-center rounded-md border border-border/60 bg-background p-2">
        {/* Orientation Side Labels */}
        <div className="pointer-events-none absolute top-2 right-3 left-3 flex justify-between font-mono text-[10px] text-muted-foreground/60 uppercase">
          <span>{mirror ? "Left (L)" : "Right (R)"}</span>
          <span>{mirror ? "Right (R)" : "Left (L)"}</span>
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
            const validA = keypoints[a][2] >= threshold;
            const validB = keypoints[b][2] >= threshold;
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

          {/* Keypoint Joint Nodes */}
          {SCHEMATIC_COORDS.map(([rawX, y], index) => {
            const x = projectX(rawX);
            const score = keypoints[index][2];
            const isValid = score >= threshold;
            const isSelected = activeIndex === index;
            const isHovered = hoveredIdx === index;
            const isFace = index <= 4;
            const radius = isFace ? 2.2 : 3.0;

            return (
              <g
                key={index}
                className="cursor-pointer"
                onClick={() => {
                  if (tool === "remove" && isValid) {
                    onKeypointRemove(index);
                  } else {
                    onSelectKeypoint(isSelected ? null : index);
                  }
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (isSelected) {
                    onSelectKeypoint(null);
                  }
                }}
                onPointerEnter={() => setHoveredIdx(index)}
                onPointerLeave={() =>
                  setHoveredIdx((prev) => (prev === index ? null : prev))
                }
              >
                {/* Invisible larger hit target */}
                <circle cx={x} cy={y} r={7.5} fill="transparent" />

                {/* Selected outer glow ring */}
                {isSelected && (
                  <circle
                    cx={x}
                    cy={y}
                    r={radius + 2.2}
                    className="fill-none stroke-cyan-400"
                    strokeWidth={1.1}
                  />
                )}

                {/* Joint Circle */}
                <circle
                  cx={x}
                  cy={y}
                  r={isHovered ? radius + 0.6 : radius}
                  strokeWidth={1.2}
                  strokeDasharray={
                    !isValid && !isSelected ? "1.6 1.2" : undefined
                  }
                  className={cn(
                    "transition-all",
                    isSelected
                      ? "fill-cyan-400 stroke-white"
                      : isValid
                        ? tool === "remove"
                          ? "fill-emerald-400 stroke-neutral-950 hover:fill-red-400"
                          : "fill-emerald-400 stroke-neutral-950 hover:fill-emerald-300"
                        : "fill-neutral-900 stroke-orange-400/90 hover:fill-orange-500/20",
                  )}
                />
              </g>
            );
          })}
        </svg>

        {/* Legend */}
        <div className="mt-1 flex items-center justify-center gap-4 text-[10px] text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-emerald-400" />
            Valid
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full border border-orange-400 border-dashed bg-neutral-900" />
            Missing / Low
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-cyan-400 ring-2 ring-cyan-400/40" />
            Armed
          </span>
        </div>
      </div>
    </div>
  );
}
