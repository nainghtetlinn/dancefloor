"use client";

import { memo, useId, useMemo } from "react";
import {
  type BodyFramingProfile,
  projectFramingSilhouette,
} from "../_lib/body-framing";

const FRAMING_SILHOUETTE_COLOR = "#22d3ee";
const FRAMING_OUTLINE_STROKE_WIDTH = 1.05;
const FRAMING_INTERIOR_OPACITY = 0.1;

interface FramingSilhouetteProps {
  profile: BodyFramingProfile;
  aspectRatio: number;
}

/**
 * Renders the centered, glowing constant standing Framing Silhouette SVG
 * aligned 1:1 with the uncropped live webcam frame during Body Framing.
 */
export const FramingSilhouette = memo(function FramingSilhouette({
  profile,
  aspectRatio,
}: FramingSilhouetteProps) {
  const maskId = useId();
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
      style={{
        filter: "drop-shadow(0 0 12px rgba(34, 211, 238, 0.72))",
      }}
    >
      <defs>
        <mask id={maskId}>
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

          <g fill="black" strokeLinejoin="round" strokeLinecap="round">
            {projection.bodyLayers.map((layer, layerIndex) =>
              layer.fillPaths.map((path, pathIndex) => (
                <path
                  key={`mask-fill-${layerIndex}-${pathIndex}`}
                  d={path.d}
                  stroke={path.expandWidth ? "black" : "none"}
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
              fill="black"
            />
          )}
        </mask>
      </defs>

      <g
        opacity={FRAMING_INTERIOR_OPACITY}
        fill={FRAMING_SILHOUETTE_COLOR}
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        {projection.bodyLayers.map((layer, layerIndex) =>
          layer.fillPaths.map((path, pathIndex) => (
            <path
              key={`fill-${layerIndex}-${pathIndex}`}
              d={path.d}
              stroke={path.expandWidth ? FRAMING_SILHOUETTE_COLOR : "none"}
              strokeWidth={path.expandWidth ?? 0}
            />
          )),
        )}
        {projection.head && (
          <circle
            cx={projection.head.cx}
            cy={projection.head.cy}
            r={projection.headRadius}
          />
        )}
      </g>

      <rect
        x={0}
        y={0}
        width={projection.width}
        height={projection.height}
        fill={FRAMING_SILHOUETTE_COLOR}
        mask={`url(#${maskId})`}
      />
    </svg>
  );
});
