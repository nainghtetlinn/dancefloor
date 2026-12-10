"use client";

import { useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
import type { KeyPoseCue } from "@/lib/choreography";
import {
  CUE_ARRIVAL_OFFSET,
  CUE_TOTAL_DURATION_MS,
  type CueAnimationOffsetInput,
  computeCueAnimationOffsetMs,
  DEFAULT_CUE_ASPECT_RATIO,
  projectCueSkeleton,
  selectCueMotionKeyframes,
  shouldResyncCueDrift,
} from "@/lib/cue-lane";

const CUE_TRAVEL_KEYFRAMES: Keyframe[] = [
  { transform: "translate3d(100%, 0, 0)", offset: 0 },
  { transform: "translate3d(0%, 0, 0)", offset: CUE_ARRIVAL_OFFSET },
  { transform: "translate3d(0%, 0, 0)", offset: 1 },
];

const CUE_ANIMATION_OPTIONS: KeyframeAnimationOptions = {
  duration: CUE_TOTAL_DURATION_MS,
  easing: "linear",
  fill: "forwards",
};

const HIT_ZONE_PULSE_KEYFRAMES: Keyframe[] = [
  { opacity: 0, transform: "scaleY(0.25)", offset: 0 },
  {
    opacity: 1,
    transform: "scaleY(1)",
    offset: 0.3,
    easing: "cubic-bezier(0.22, 1, 0.36, 1)",
  },
  { opacity: 0, transform: "scaleY(1.12)", offset: 1 },
];

const HIT_ZONE_PULSE_OPTIONS: KeyframeAnimationOptions = {
  duration: 380,
  easing: "ease-out",
  fill: "none",
};

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
const CUE_HEAD_RADIUS = 4.5;
const CUE_HEAD_FILL = "#22d3ee";
const CUE_BODY_FILL = "#701a75";
const CUE_BODY_OUTLINE = "#e879f9";
const CUE_BODY_OUTLINE_STROKE_WIDTH = 2;

function subscribeReducedMotion(onStoreChange: () => void): () => void {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return () => {};
  }
  const mediaQuery = window.matchMedia(REDUCED_MOTION_QUERY);
  mediaQuery.addEventListener("change", onStoreChange);
  return () => mediaQuery.removeEventListener("change", onStoreChange);
}

function getReducedMotionSnapshot(): boolean {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return false;
  }
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

function getReducedMotionServerSnapshot(): boolean {
  return false;
}

function syncAnimationListDrift(
  animations: readonly Animation[],
  offsetInput: CueAnimationOffsetInput,
): void {
  const expectedOffsetMs = computeCueAnimationOffsetMs(offsetInput);

  for (const anim of animations) {
    const currentMs =
      typeof anim.currentTime === "number" ? anim.currentTime : null;
    if (
      shouldResyncCueDrift({
        animationCurrentTimeMs: currentMs,
        expectedOffsetMs,
      })
    ) {
      anim.currentTime = expectedOffsetMs;
    }
  }
}

function syncAnimationPlayState(
  animations: readonly Animation[],
  isPlaying: boolean,
  offsetInput: CueAnimationOffsetInput,
): void {
  if (animations.length === 0) return;

  if (isPlaying) {
    syncAnimationListDrift(animations, offsetInput);
    for (const anim of animations) {
      anim.play();
    }
  } else {
    for (const anim of animations) {
      anim.pause();
    }
  }
}

interface KeyPoseCueItemProps {
  cue: KeyPoseCue;
  videoAspectRatio: number;
  isPlaying: boolean;
  prefersReducedMotion: boolean;
  getPlaybackTime: () => number;
  registerCueSync: (listener: (playbackTimeSec: number) => void) => () => void;
}

function KeyPoseCueItem({
  cue,
  videoAspectRatio,
  isPlaying,
  prefersReducedMotion,
  getPlaybackTime,
  registerCueSync,
}: KeyPoseCueItemProps) {
  const travelRef = useRef<HTMLDivElement | null>(null);
  const motionRef = useRef<HTMLDivElement | null>(null);
  const animationsRef = useRef<Animation[]>([]);
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  const poseTimestamp = cue.pose.timestamp;

  const projection = useMemo(
    () => projectCueSkeleton(cue.pose.keypoints, videoAspectRatio),
    [cue.pose.keypoints, videoAspectRatio],
  );

  // Create compositor-thread WAAPI animations and cancel synchronously before unmount / <Activity> hide
  useLayoutEffect(() => {
    const travelEl = travelRef.current;
    const motionEl = motionRef.current;
    if (
      !travelEl ||
      !motionEl ||
      typeof travelEl.animate !== "function" ||
      typeof motionEl.animate !== "function"
    ) {
      return;
    }

    const playbackTimeSec = getPlaybackTime();
    const initialOffsetMs = computeCueAnimationOffsetMs({
      playbackTimeSec,
      poseAudioTimestampSec: poseTimestamp,
    });

    const travelAnim = travelEl.animate(
      CUE_TRAVEL_KEYFRAMES,
      CUE_ANIMATION_OPTIONS,
    );
    const motionAnim = motionEl.animate(
      selectCueMotionKeyframes(prefersReducedMotion),
      CUE_ANIMATION_OPTIONS,
    );

    travelAnim.currentTime = initialOffsetMs;
    motionAnim.currentTime = initialOffsetMs;

    const animations = [travelAnim, motionAnim];
    animationsRef.current = animations;
    syncAnimationPlayState(animations, isPlayingRef.current, {
      playbackTimeSec,
      poseAudioTimestampSec: poseTimestamp,
    });

    const unregisterSync = registerCueSync((nextPlaybackTimeSec) => {
      syncAnimationListDrift(animationsRef.current, {
        playbackTimeSec: nextPlaybackTimeSec,
        poseAudioTimestampSec: poseTimestamp,
      });
    });

    return () => {
      unregisterSync();
      for (const anim of animationsRef.current) {
        anim.cancel();
      }
      animationsRef.current = [];
    };
  }, [poseTimestamp, prefersReducedMotion, getPlaybackTime, registerCueSync]);

  // Pause/resume WAAPI animations synchronously on session transitions without jumps
  useLayoutEffect(() => {
    syncAnimationPlayState(animationsRef.current, isPlaying, {
      playbackTimeSec: getPlaybackTime(),
      poseAudioTimestampSec: poseTimestamp,
    });
  }, [isPlaying, poseTimestamp, getPlaybackTime]);

  return (
    <div
      ref={travelRef}
      data-cue-index={cue.index}
      className="pointer-events-none absolute inset-0 will-change-transform"
    >
      <div className="absolute top-1/2 left-0 -translate-x-1/2 -translate-y-1/2">
        <div
          ref={motionRef}
          className={
            prefersReducedMotion
              ? "will-change-[opacity]"
              : "will-change-[transform,opacity]"
          }
        >
          <svg
            viewBox={projection.viewBox}
            aria-hidden="true"
            style={{ aspectRatio: String(projection.aspectRatio) }}
            className="block h-18 w-auto max-w-36 overflow-visible sm:h-20 sm:max-w-44 md:h-24 md:max-w-48 lg:h-30 lg:max-w-56 xl:h-34 xl:max-w-64"
          >
            {projection.bodyLayers.map((layer, layerIndex) => (
              <g key={`layer-${layerIndex}`}>
                <g
                  fill="none"
                  stroke={CUE_BODY_OUTLINE}
                  strokeWidth={CUE_BODY_OUTLINE_STROKE_WIDTH}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                >
                  {layer.outlinePaths.map((d, pathIndex) => (
                    <path key={`outline-${pathIndex}`} d={d} />
                  ))}
                </g>
                <g fill={CUE_BODY_FILL}>
                  {layer.fillPaths.map((d, pathIndex) => (
                    <path key={`fill-${pathIndex}`} d={d} />
                  ))}
                </g>
              </g>
            ))}
            {projection.head ? (
              <circle
                cx={projection.head.cx}
                cy={projection.head.cy}
                r={CUE_HEAD_RADIUS}
                fill={CUE_HEAD_FILL}
              />
            ) : null}
          </svg>
        </div>
      </div>
    </div>
  );
}

interface CueLaneProps {
  activeCues: readonly KeyPoseCue[];
  cueRunKey: number;
  videoAspectRatio?: number;
  isPlaying: boolean;
  getPlaybackTime: () => number;
  registerCueSync: (listener: (playbackTimeSec: number) => void) => () => void;
  registerHitZonePulse: (listener: () => void) => () => void;
}

/**
 * Lower-right Cue Lane overlay (shared by Play Stage and Studio Preview)
 * containing a guide rail, cyan/fuchsia Hit-Zone ring with arrival pulse,
 * and compositor-animated aspect-preserving inline SVG Key Pose Cues.
 */
export function CueLane({
  activeCues,
  cueRunKey,
  videoAspectRatio = DEFAULT_CUE_ASPECT_RATIO,
  isPlaying,
  getPlaybackTime,
  registerCueSync,
  registerHitZonePulse,
}: CueLaneProps) {
  const hitZonePulseRef = useRef<HTMLDivElement | null>(null);
  const hitZonePulseAnimRef = useRef<Animation | null>(null);
  const prefersReducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot,
  );

  useLayoutEffect(() => {
    if (prefersReducedMotion) {
      hitZonePulseAnimRef.current?.cancel();
      hitZonePulseAnimRef.current = null;
      return;
    }

    const unregister = registerHitZonePulse(() => {
      const pulseEl = hitZonePulseRef.current;
      if (!pulseEl || typeof pulseEl.animate !== "function") return;
      hitZonePulseAnimRef.current?.cancel();
      hitZonePulseAnimRef.current = pulseEl.animate(
        HIT_ZONE_PULSE_KEYFRAMES,
        HIT_ZONE_PULSE_OPTIONS,
      );
    });

    return () => {
      unregister();
      hitZonePulseAnimRef.current?.cancel();
      hitZonePulseAnimRef.current = null;
    };
  }, [prefersReducedMotion, registerHitZonePulse]);

  return (
    <div
      aria-hidden="true"
      data-cue-lane="true"
      className="pointer-events-none absolute inset-x-0 bottom-3 z-20 h-24 select-none sm:bottom-4 sm:h-26 md:h-28 lg:h-36 xl:h-40"
    >
      {/* Runway span: left edge aligns with Hit-Zone center (0%), right edge with cue spawn (100%) */}
      <div className="absolute inset-y-0 right-11 left-[max(47%,11rem)] sm:right-14 sm:left-1/2 md:right-16 md:left-[65%] lg:right-20 xl:right-24">
        <div className="absolute right-[-1.5rem] bottom-0 left-0 h-px bg-gradient-to-r from-cyan-400/60 via-fuchsia-400/30 to-transparent" />

        <div
          ref={hitZonePulseRef}
          data-cue-hit-zone-pulse="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-22 origin-bottom -translate-x-1/2 bg-gradient-to-t from-cyan-400/55 via-fuchsia-500/25 to-transparent opacity-0 will-change-[transform,opacity] sm:w-24 md:w-28 lg:w-36 xl:w-42"
        />

        <div
          data-cue-hit-zone="true"
          className="absolute bottom-0 left-0 h-1 w-22 -translate-x-1/2 rounded-full bg-gradient-to-r from-cyan-300/60 via-cyan-300 to-fuchsia-400/70 shadow-[0_0_16px_rgba(34,211,238,0.6),0_0_8px_rgba(217,70,239,0.4)] sm:h-1.5 sm:w-24 md:w-28 lg:w-36 xl:w-42"
        />

        {activeCues.map((cue) => (
          <KeyPoseCueItem
            key={`${cueRunKey}-${cue.index}`}
            cue={cue}
            videoAspectRatio={videoAspectRatio}
            isPlaying={isPlaying}
            prefersReducedMotion={prefersReducedMotion}
            getPlaybackTime={getPlaybackTime}
            registerCueSync={registerCueSync}
          />
        ))}
      </div>
    </div>
  );
}
