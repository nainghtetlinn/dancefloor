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
          {hoveredIdx !== null
            ? KEYPOINT_NAMES[hoveredIdx]
            : activeIndex !== null && KEYPOINT_NAMES[activeIndex]}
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

          {/* Keypoint Nodes */}
          {SCHEMATIC_COORDS.map(([sx, sy], i) => {
            const [_, __, score] = keypoints[i];
            const isValid = score >= threshold;
            const isActive = activeIndex === i;
            const isHovered = hoveredIdx === i;

            return (
              <g
                key={KEYPOINT_NAMES[i]}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(i)}
                onMouseLeave={() => setHoveredIdx(null)}
                onClick={() => {
                  if (tool === "remove") {
                    onKeypointRemove(i);
                  } else {
                    onSelectKeypoint(isActive ? null : i);
                  }
                }}
              >
                {/* Generous invisible touch target */}
                <circle cx={projectX(sx)} cy={sy} r={6.5} fill="transparent" />

                {/* Outer halo on active/hover */}
                {(isActive || isHovered) && (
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
  );
}
