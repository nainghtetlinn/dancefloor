"use client";

import type { StageAtmosphereMode } from "@/components/stage-floor";
import { cn } from "@/lib/utils";

const STAGE_LIGHTING_BEAMS = [
  {
    side: "cyan",
    positionClass: "-left-[8%] -rotate-[18deg] sm:left-[2%] sm:-rotate-[24deg]",
    rgb: "34, 211, 238",
    delay: undefined,
  },
  {
    side: "magenta",
    positionClass: "-right-[8%] rotate-[18deg] sm:right-[2%] sm:rotate-[24deg]",
    rgb: "217, 70, 239",
    delay: "0.4s",
  },
] as const;

const BEAM_MASK_STYLE = {
  clipPath: "polygon(38% 0%, 62% 0%, 100% 100%, 0% 100%)",
  maskImage:
    "linear-gradient(90deg, transparent 0%, black 26%, black 74%, transparent 100%)",
  WebkitMaskImage:
    "linear-gradient(90deg, transparent 0%, black 26%, black 74%, transparent 100%)",
} as const;

const HORIZON_ARC_MASK =
  "linear-gradient(180deg, black 0%, black 50%, transparent 50%, transparent 54.5%, black 54.5%, black 61.5%, transparent 61.5%, transparent 66.5%, black 66.5%, black 73.5%, transparent 73.5%, transparent 79%, black 79%, black 85.5%, transparent 85.5%, transparent 91%, black 91%, black 100%)";

const BEAM_ANIMATION_BY_MODE: Record<StageAtmosphereMode, string> = {
  idle: "animate-[stage-beam-idle_5.5s_ease-in-out_infinite] motion-reduce:animate-none",
  playing:
    "animate-[stage-beam-playing_1.6s_ease-in-out_infinite] motion-reduce:animate-none",
  paused: "opacity-45",
};

const GRID_ANIMATION_BY_MODE: Record<StageAtmosphereMode, string> = {
  idle: "animate-[gridPan_4.8s_linear_infinite] opacity-85 motion-reduce:animate-none",
  playing:
    "animate-[gridPan_2.2s_linear_infinite] opacity-100 motion-reduce:animate-none",
  paused: "opacity-60",
};

interface StageAtmosphereProps {
  mode?: StageAtmosphereMode;
}

/**
 * Shared futuristic neon-pop-retro stage atmosphere behind the Main Stage
 * across both the Play Stage and Studio's chroma-key Track preview.
 */
export function StageAtmosphere({ mode = "idle" }: StageAtmosphereProps) {
  return (
    <div
      aria-hidden="true"
      data-stage-atmosphere-layer={mode}
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden bg-[#09081a]"
    >
      {/* Deep midnight-violet radial sky & horizon bloom */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 85% 65% at 50% 60%, rgba(88, 28, 135, 0.44) 0%, rgba(26, 17, 62, 0.88) 46%, #09081a 88%)",
        }}
      />
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 68% 36% at 50% 72%, rgba(217, 70, 239, 0.22) 0%, rgba(34, 211, 238, 0.12) 48%, transparent 80%)",
        }}
      />

      {/* Glowing segmented retro-pop horizon arc clipped at the horizon line */}
      <div className="absolute inset-x-0 top-0 bottom-[26%] overflow-hidden">
        <div
          className={cn(
            "absolute bottom-0 left-1/2 aspect-square h-[52%] max-h-[300px] min-h-[140px] -translate-x-1/2 translate-y-[22%] transition-opacity duration-300 motion-reduce:transition-none",
            mode === "paused" ? "opacity-55" : "opacity-90",
          )}
        >
          <div
            className="absolute -inset-6 rounded-full blur-2xl"
            style={{
              background:
                "radial-gradient(circle, rgba(217, 70, 239, 0.34) 0%, rgba(34, 211, 238, 0.16) 50%, transparent 74%)",
            }}
          />
          <div
            className="relative size-full rounded-full"
            style={{
              background:
                "linear-gradient(180deg, rgba(253, 224, 71, 0.72) 0%, rgba(244, 114, 182, 0.78) 44%, rgba(217, 70, 239, 0.7) 74%, rgba(34, 211, 238, 0.5) 100%)",
              maskImage: HORIZON_ARC_MASK,
              WebkitMaskImage: HORIZON_ARC_MASK,
            }}
          />
        </div>
      </div>

      {/* Horizon laser line */}
      <div className="absolute inset-x-0 bottom-[26%] h-px bg-gradient-to-r from-transparent via-cyan-300/70 to-transparent shadow-[0_0_16px_rgba(34,211,238,0.55)]" />

      {/* Crisp cyan/magenta perspective laser grid */}
      <div
        className={cn(
          "absolute top-[74%] -left-[55%] h-[78%] w-[210%] origin-top transition-opacity duration-300 motion-reduce:transition-none",
          GRID_ANIMATION_BY_MODE[mode],
        )}
        style={{
          transform: "perspective(420px) rotateX(68deg)",
          backgroundImage:
            "linear-gradient(rgba(217, 70, 239, 0.32) 1px, transparent 1px), linear-gradient(90deg, rgba(34, 211, 238, 0.32) 1px, transparent 1px)",
          backgroundSize: "56px 70px",
          maskImage:
            "linear-gradient(180deg, black 0%, black 70%, transparent 100%)",
          WebkitMaskImage:
            "linear-gradient(180deg, black 0%, black 70%, transparent 100%)",
        }}
      />

      {/* Subtle stationary arcade scanlines */}
      <div
        className="absolute inset-0 opacity-50"
        style={{
          backgroundImage:
            "repeating-linear-gradient(180deg, rgba(255, 255, 255, 0.03) 0px, rgba(255, 255, 255, 0.03) 1px, transparent 1px, transparent 4px)",
        }}
      />

      {/* Angled cyan & magenta Stage Lighting beams */}
      {STAGE_LIGHTING_BEAMS.map((beam) => (
        <div
          key={beam.side}
          className={cn(
            "absolute -top-[8%] h-[108%] w-[62%] origin-top sm:w-[46%]",
            beam.positionClass,
          )}
        >
          <div
            className={cn("size-full", BEAM_ANIMATION_BY_MODE[mode])}
            style={{
              ...BEAM_MASK_STYLE,
              animationDelay: beam.delay,
              background: `linear-gradient(180deg, rgba(${beam.rgb}, 0.22) 0%, rgba(${beam.rgb}, 0.08) 54%, transparent 92%)`,
            }}
          />
        </div>
      ))}
    </div>
  );
}
