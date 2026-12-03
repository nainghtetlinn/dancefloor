"use client";

import { useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
import type { KeyPoseCue } from "@/lib/choreography";
import {
  CUE_ARRIVAL_OFFSET,
  CUE_TOTAL_DURATION_MS,
  type CueAnimationOffsetInput,
  computeCueAnimationOffsetMs,
  projectCueSkeleton,
  selectCueMotionKeyframes,
  shouldResyncCueDrift,
} from "../_lib/cue-lane";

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
  { opacity: 0.9, transform: "scale(1)", offset: 0 },
  {
    opacity: 1,
    transform: "scale(1.28)",
    offset: 0.35,
    easing: "cubic-bezier(0.22, 1, 0.36, 1)",
  },
  { opacity: 0, transform: "scale(1.42)", offset: 1 },
];

const HIT_ZONE_PULSE_OPTIONS: KeyframeAnimationOptions = {
  duration: 320,
  easing: "ease-out",
  fill: "none",
};

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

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
  isPlaying: boolean;
  prefersReducedMotion: boolean;
  getPlaybackTime: () => number;
  registerCueSync: (listener: (playbackTimeSec: number) => void) => () => void;
}

function KeyPoseCueItem({
  cue,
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

  const projection = useMemo(
    () => projectCueSkeleton(cue.pose.keypoints),
    [cue.pose.keypoints],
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
      poseAudioTimestampSec: cue.pose.audioTimestamp,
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
      poseAudioTimestampSec: cue.pose.audioTimestamp,
    });

    const unregisterSync = registerCueSync((nextPlaybackTimeSec) => {
      syncAnimationListDrift(animationsRef.current, {
        playbackTimeSec: nextPlaybackTimeSec,
        poseAudioTimestampSec: cue.pose.audioTimestamp,
      });
    });

    return () => {
      unregisterSync();
      for (const anim of animationsRef.current) {
        anim.cancel();
      }
      animationsRef.current = [];
    };
  }, [
    cue.pose.audioTimestamp,
    prefersReducedMotion,
    getPlaybackTime,
    registerCueSync,
  ]);

  // Pause/resume WAAPI animations synchronously on session transitions without jumps
  useLayoutEffect(() => {
    syncAnimationPlayState(animationsRef.current, isPlaying, {
      playbackTimeSec: getPlaybackTime(),
      poseAudioTimestampSec: cue.pose.audioTimestamp,
    });
  }, [isPlaying, cue.pose.audioTimestamp, getPlaybackTime]);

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
            className="block aspect-[4/3] w-14 overflow-visible sm:w-16 md:w-20 lg:w-24"
          >
            <g stroke="#d946ef" strokeWidth={2.5} strokeLinecap="round">
              {projection.segments.map((segment) => (
                <line
                  key={`${segment.from}-${segment.to}`}
                  x1={segment.x1}
                  y1={segment.y1}
                  x2={segment.x2}
                  y2={segment.y2}
                />
              ))}
            </g>
            <g fill="#22d3ee">
              {projection.joints.map((joint) => (
                <circle key={joint.index} cx={joint.cx} cy={joint.cy} r={2.5} />
              ))}
            </g>
          </svg>
        </div>
      </div>
    </div>
  );
}

interface CueLaneProps {
  activeCues: readonly KeyPoseCue[];
  cueRunKey: number;
  isPlaying: boolean;
  getPlaybackTime: () => number;
  registerCueSync: (listener: (playbackTimeSec: number) => void) => () => void;
  registerHitZonePulse: (listener: () => void) => () => void;
}

/**
 * Lower-right Play Stage Cue Lane overlay containing a subtle guide rail,
 * neutral cyan/fuchsia Hit-Zone ring with arrival pulse, and compositor-animated
 * 4:3 inline SVG Key Pose Cues.
 */
export function CueLane({
  activeCues,
  cueRunKey,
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
      className="pointer-events-none absolute inset-x-0 bottom-3 z-20 h-20 select-none sm:bottom-4 sm:h-24 md:h-28 lg:h-32"
    >
      {/* Runway span: left edge aligns with Hit-Zone center (0%), right edge with cue spawn (100%) */}
      <div className="absolute inset-y-0 right-9 left-[max(47%,11rem)] sm:right-12 sm:left-[max(45%,14.5rem)] md:right-14 md:left-[75%] lg:right-16">
        <div className="absolute top-1/2 right-[-1.5rem] left-0 h-px -translate-y-1/2 bg-gradient-to-r from-cyan-400/50 via-fuchsia-400/25 to-transparent" />

        <div
          data-cue-hit-zone="true"
          className="absolute top-1/2 left-0 size-12 -translate-x-1/2 -translate-y-1/2 rounded-full border border-cyan-300/65 bg-cyan-400/[0.04] shadow-[0_0_16px_rgba(34,211,238,0.28),inset_0_0_10px_rgba(217,70,239,0.18)] sm:size-14 md:size-18 lg:size-20"
        >
          <div className="absolute inset-1.5 rounded-full border border-fuchsia-400/45" />
          <div
            ref={hitZonePulseRef}
            data-cue-hit-zone-pulse="true"
            className="pointer-events-none absolute inset-0 rounded-full border border-cyan-300/80 opacity-0 shadow-[0_0_22px_rgba(34,211,238,0.72),0_0_14px_rgba(217,70,239,0.55)] will-change-[transform,opacity]"
          />
        </div>

        {activeCues.map((cue) => (
          <KeyPoseCueItem
            key={`${cueRunKey}-${cue.index}`}
            cue={cue}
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
