"use client";

import { memo, useId, useMemo } from "react";
import {
  type BodyFramingProfile,
  type FramingSilhouetteProjection,
  projectFramingSilhouette,
} from "../_lib/body-framing";

const CYAN_RGB = [34, 211, 238] as const;
const GREEN_RGB = [74, 222, 128] as const;
const FRAMING_OUTLINE_STROKE_WIDTH = 1.05;
const FRAMING_BASE_INTERIOR_OPACITY = 0.1;
const FRAMING_LOCKED_INTERIOR_OPACITY = 0.34;

function interpolateFramingColor(progress: number): {
  stroke: string;
  glow: string;
} {
  const r = Math.round(CYAN_RGB[0] + (GREEN_RGB[0] - CYAN_RGB[0]) * progress);
  const g = Math.round(CYAN_RGB[1] + (GREEN_RGB[1] - CYAN_RGB[1]) * progress);
  const b = Math.round(CYAN_RGB[2] + (GREEN_RGB[2] - CYAN_RGB[2]) * progress);
  const glowAlpha = (0.72 + 0.18 * progress).toFixed(2);
  const glowRadius = Math.round(12 + 10 * progress);
  return {
    stroke: `rgb(${r}, ${g}, ${b})`,
    glow: `drop-shadow(0 0 ${glowRadius}px rgba(${r}, ${g}, ${b}, ${glowAlpha}))`,
  };
}

function SilhouetteFillShapes({
  projection,
  color,
}: {
  projection: FramingSilhouetteProjection;
  color: string;
}) {
  return (
    <>
      <g fill={color} strokeLinejoin="round" strokeLinecap="round">
        {projection.bodyLayers.map((layer, layerIndex) =>
          layer.fillPaths.map((path, pathIndex) => (
            <path
              key={`f-${layerIndex}-${pathIndex}`}
              d={path.d}
              stroke={path.expandWidth ? color : "none"}
              strokeWidth={path.expandWidth ?? 0}
            />
          )),
        )}
      </g>
      {projection.head && (
        <circle
          cx={projection.head.cx}
          cy={projection.head.cy}
          r={projection.headRadius}
          fill={color}
        />
      )}
    </>
  );
}

interface FramingSilhouetteProps {
  profile: BodyFramingProfile;
  aspectRatio: number;
  lockInProgress?: number;
}

/**
 * Renders the centered, glowing constant standing Framing Silhouette SVG
 * aligned 1:1 with the uncropped live webcam frame during Body Framing,
 * shifting from cyan to green with a bottom-to-top fill during lock-in.
 */
export const FramingSilhouette = memo(function FramingSilhouette({
  profile,
  aspectRatio,
  lockInProgress = 0,
}: FramingSilhouetteProps) {
  const baseId = useId();
  const outlineMaskId = `${baseId}-outline`;
  const fillMaskId = `${baseId}-fill`;
  const fillGradientId = `${baseId}-gradient`;

  const clampedProgress = Math.max(0, Math.min(1, lockInProgress));
  const fillPercent = Math.round(clampedProgress * 100);
  const { stroke, glow } = interpolateFramingColor(clampedProgress);

  const projection = useMemo(
    () => projectFramingSilhouette(profile, aspectRatio),
    [profile, aspectRatio],
  );

  return (
    <svg
      viewBox={projection.viewBox}
      aria-hidden="true"
      data-framing-profile={profile}
      className="pointer-events-none absolute inset-0 size-full"
      style={{ filter: glow }}
    >
      <defs>
        <linearGradient id={fillGradientId} x1="0" y1="1" x2="0" y2="0">
          <stop
            offset="0%"
            stopColor={stroke}
            stopOpacity={FRAMING_LOCKED_INTERIOR_OPACITY}
          />
          <stop
            offset={`${fillPercent}%`}
            stopColor={stroke}
            stopOpacity={FRAMING_LOCKED_INTERIOR_OPACITY}
          />
          <stop
            offset={`${fillPercent}%`}
            stopColor={stroke}
            stopOpacity={FRAMING_BASE_INTERIOR_OPACITY}
          />
          <stop
            offset="100%"
            stopColor={stroke}
            stopOpacity={FRAMING_BASE_INTERIOR_OPACITY}
          />
        </linearGradient>

        <mask id={fillMaskId}>
          <rect
            x={0}
            y={0}
            width={projection.width}
            height={projection.height}
            fill="black"
          />
          <SilhouetteFillShapes projection={projection} color="white" />
        </mask>

        <mask id={outlineMaskId}>
          <rect
            x={0}
            y={0}
            width={projection.width}
            height={projection.height}
            fill="black"
          />
          <g
            fill="none"
            stroke="white"
            strokeLinejoin="round"
            strokeLinecap="round"
          >
            {projection.bodyLayers.map((layer, layerIndex) =>
              layer.outlinePaths.map((path, pathIndex) => (
                <path
                  key={`mask-out-${layerIndex}-${pathIndex}`}
                  d={path.d}
                  strokeWidth={
                    (path.expandWidth ?? 0) + FRAMING_OUTLINE_STROKE_WIDTH
                  }
                />
              )),
            )}
          </g>
          {projection.head && (
            <circle
              cx={projection.head.cx}
              cy={projection.head.cy}
              r={projection.headRadius + FRAMING_OUTLINE_STROKE_WIDTH / 2}
              fill="white"
            />
          )}
          <SilhouetteFillShapes projection={projection} color="black" />
        </mask>
      </defs>

      <rect
        x={0}
        y={0}
        width={projection.width}
        height={projection.height}
        fill={`url(#${fillGradientId})`}
        mask={`url(#${fillMaskId})`}
      />

      <rect
        x={0}
        y={0}
        width={projection.width}
        height={projection.height}
        fill={stroke}
        mask={`url(#${outlineMaskId})`}
      />
    </svg>
  );
});
