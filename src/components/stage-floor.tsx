"use client";

import { cn } from "@/lib/utils";

export type StageAtmosphereMode = "idle" | "playing" | "paused";

const FLOOR_ANIMATION_BY_MODE: Record<StageAtmosphereMode, string> = {
  idle: "animate-[stage-floor-idle_5s_ease-in-out_infinite] motion-reduce:animate-none",
  playing:
    "animate-[stage-floor-playing_1.6s_ease-in-out_infinite] motion-reduce:animate-none",
  paused:
    "opacity-55 transition-opacity duration-300 motion-reduce:transition-none",
};

const SPOTLIGHT_OPACITY_BY_MODE: Record<StageAtmosphereMode, string> = {
  idle: "opacity-75",
  playing: "opacity-100",
  paused: "opacity-40",
};

const FLOOR_FRAME_BY_SIZE = {
  stage: {
    containerClass:
      "inset-x-[12%] top-[calc(100%-10px)] h-11 sm:inset-x-[14%] sm:h-12",
    perspective: "260px",
  },
  compact: {
    containerClass: "inset-x-[14%] top-[calc(100%-8px)] h-9",
    perspective: "220px",
  },
} as const;

interface StageFloorProps {
  atmosphereMode?: StageAtmosphereMode;
  size?: keyof typeof FLOOR_FRAME_BY_SIZE;
}

/**
 * Shared perspective Neon Grid Stage Floor rendered beneath the Main Stage
 * across both the Play Stage and Studio's chroma-key Track preview.
 */
export function StageFloor({
  atmosphereMode = "idle",
  size = "stage",
}: StageFloorProps) {
  const frame = FLOOR_FRAME_BY_SIZE[size];

  return (
    <div
      aria-hidden="true"
      data-stage-floor={atmosphereMode}
      className={cn("pointer-events-none absolute z-0", frame.containerClass)}
      style={{ perspective: frame.perspective }}
    >
      <div
        className={cn(
          "relative size-full overflow-hidden border border-cyan-300/70 bg-[linear-gradient(180deg,rgba(14,12,38,0.9)_0%,rgba(28,12,52,0.82)_60%,rgba(10,10,28,0.94)_100%)] shadow-[0_0_24px_rgba(217,70,239,0.38),0_0_12px_rgba(34,211,238,0.28),inset_0_0_16px_rgba(34,211,238,0.2)]",
          FLOOR_ANIMATION_BY_MODE[atmosphereMode],
        )}
        style={{
          transform: "rotateX(58deg)",
          transformOrigin: "top center",
        }}
      >
        {/* Perspective cyan/magenta tile grid lines */}
        <div
          className="absolute inset-0"
          style={{
            backgroundImage:
              "linear-gradient(90deg, rgba(34, 211, 238, 0.36) 1px, transparent 1px), linear-gradient(180deg, rgba(217, 70, 239, 0.38) 1px, transparent 1px)",
            backgroundSize: "12.5% 25%",
          }}
        />

        {/* Under-foot radial spotlight pool */}
        <div
          className={cn(
            "absolute inset-0 bg-[radial-gradient(ellipse_60%_74%_at_50%_46%,rgba(34,211,238,0.44)_0%,rgba(217,70,239,0.28)_48%,transparent_82%)] transition-opacity duration-300 motion-reduce:transition-none",
            SPOTLIGHT_OPACITY_BY_MODE[atmosphereMode],
          )}
        />

        {/* Inner beveled neon rim & top edge highlight */}
        <div className="absolute inset-[3px] border border-fuchsia-400/55 shadow-[inset_0_0_10px_rgba(217,70,239,0.28)]" />
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-cyan-300/75 via-fuchsia-300/85 to-cyan-300/75" />
      </div>
    </div>
  );
}
