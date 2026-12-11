"use client";

import {
  memo,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from "react";
import type { CueSyncListener } from "@/hooks/use-cue-lane-sync";
import type { KeyPoseCue, VideoKeyPose } from "@/lib/choreography";
import {
  CUE_ARRIVAL_OFFSET,
  CUE_POSE_THRESHOLD,
  CUE_TOTAL_DURATION_MS,
  type CueAnimationOffsetInput,
  computeCueAnimationOffsetMs,
  DEFAULT_CUE_ASPECT_RATIO,
  getCachedCueSkeletonProjection,
  selectCueMotionKeyframes,
  shouldResyncCueDrift,
} from "@/lib/cue-lane";
import type { Keypoints } from "@/stores/useMoveNetStore";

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
const CUE_HEAD_FILL = "#22d3ee";
const CUE_BODY_FILL = "#86198f";
const CUE_BODY_OUTLINE = "#e879f9";
const CUE_BODY_OUTLINE_STROKE_WIDTH = 1.35;
const HIT_ZONE_WIDTH_CLASS = "w-20 sm:w-22 md:w-25 lg:w-28 xl:w-32";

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
  forceSync = false,
  ensurePlaying = false,
): void {
  const expectedOffsetMs = computeCueAnimationOffsetMs(offsetInput);

  for (const anim of animations) {
    const currentMs =
      typeof anim.currentTime === "number" ? anim.currentTime : null;
    if (
      forceSync ||
      shouldResyncCueDrift({
        animationCurrentTimeMs: currentMs,
        expectedOffsetMs,
      })
    ) {
      anim.currentTime = expectedOffsetMs;
    }
    if (ensurePlaying && anim.playState !== "running") {
      anim.play();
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
    syncAnimationListDrift(animations, offsetInput, true, true);
  } else {
    syncAnimationListDrift(animations, offsetInput, true, false);
    for (const anim of animations) {
      anim.pause();
    }
  }
}

export interface CueSkeletonSvgProps {
  keypoints: Keypoints;
  videoAspectRatio?: number;
  threshold?: number;
  className?: string;
}

/**
 * Renders the human-shaped Cue silhouette SVG (layered torso, legs, arms, and
 * filled head circle) shared by the live Cue Lane and Studio Key Pose editor.
 */
export const CueSkeletonSvg = memo(function CueSkeletonSvg({
  keypoints,
  videoAspectRatio = DEFAULT_CUE_ASPECT_RATIO,
  threshold = CUE_POSE_THRESHOLD,
  className,
}: CueSkeletonSvgProps) {
  const projection = useMemo(
    () =>
      getCachedCueSkeletonProjection(keypoints, videoAspectRatio, threshold),
    [keypoints, videoAspectRatio, threshold],
  );

  return (
    <svg
      viewBox={projection.viewBox}
      aria-hidden="true"
      style={{ aspectRatio: String(projection.aspectRatio) }}
      className={className}
    >
      {projection.bodyLayers.map((layer, layerIndex) => (
        <g key={`layer-${layerIndex}`}>
          <g
            fill="none"
            stroke={CUE_BODY_OUTLINE}
            strokeLinejoin="round"
            strokeLinecap="round"
          >
            {layer.outlinePaths.map((path, pathIndex) => (
              <path
                key={`outline-${pathIndex}`}
                d={path.d}
                strokeWidth={
                  (path.expandWidth ?? 0) + CUE_BODY_OUTLINE_STROKE_WIDTH
                }
              />
            ))}
          </g>
          <g fill={CUE_BODY_FILL} strokeLinejoin="round" strokeLinecap="round">
            {layer.fillPaths.map((path, pathIndex) => (
              <path
                key={`fill-${pathIndex}`}
                d={path.d}
                stroke={path.expandWidth ? CUE_BODY_FILL : "none"}
                strokeWidth={path.expandWidth ?? 0}
              />
            ))}
          </g>
        </g>
      ))}
      {projection.head ? (
        <circle
          cx={projection.head.cx}
          cy={projection.head.cy}
          r={projection.headRadius}
          fill={CUE_HEAD_FILL}
        />
      ) : null}
    </svg>
  );
});

interface KeyPoseCueItemProps {
  pose: VideoKeyPose;
  cueIndex: number;
  videoAspectRatio: number;
  isPlaying: boolean;
  prefersReducedMotion: boolean;
  getPlaybackTime: () => number;
  registerCueSync: (listener: CueSyncListener) => () => void;
}

const KeyPoseCueItem = memo(function KeyPoseCueItem({
  pose,
  cueIndex,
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
  const lastAppliedPlayStateRef = useRef<boolean | null>(null);
  isPlayingRef.current = isPlaying;

  const poseTimestamp = pose.timestamp;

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
    lastAppliedPlayStateRef.current = isPlayingRef.current;
    syncAnimationPlayState(animations, isPlayingRef.current, {
      playbackTimeSec,
      poseAudioTimestampSec: poseTimestamp,
    });

    const unregisterSync = registerCueSync((nextPlaybackTimeSec, forceSync) => {
      syncAnimationListDrift(
        animationsRef.current,
        {
          playbackTimeSec: nextPlaybackTimeSec,
          poseAudioTimestampSec: poseTimestamp,
        },
        Boolean(forceSync),
        isPlayingRef.current,
      );
    });

    return () => {
      unregisterSync();
      for (const anim of animationsRef.current) {
        anim.cancel();
      }
      animationsRef.current = [];
      lastAppliedPlayStateRef.current = null;
    };
  }, [poseTimestamp, prefersReducedMotion, getPlaybackTime, registerCueSync]);

  // Pause/resume WAAPI animations synchronously on session transitions without jumps
  useLayoutEffect(() => {
    if (lastAppliedPlayStateRef.current === isPlaying) {
      return;
    }
    lastAppliedPlayStateRef.current = isPlaying;
    syncAnimationPlayState(animationsRef.current, isPlaying, {
      playbackTimeSec: getPlaybackTime(),
      poseAudioTimestampSec: poseTimestamp,
    });
  }, [isPlaying, poseTimestamp, getPlaybackTime]);

  return (
    <div
      ref={travelRef}
      data-cue-index={cueIndex}
      className="pointer-events-none absolute inset-x-0 top-1/2 h-0 will-change-transform"
    >
      <div className="absolute top-0 left-0 -translate-x-1/2 -translate-y-1/2">
        <div ref={motionRef} className="will-change-[transform,opacity]">
          <CueSkeletonSvg
            keypoints={pose.keypoints}
            videoAspectRatio={videoAspectRatio}
            className="block h-20 w-auto max-w-38 overflow-visible sm:h-22 sm:max-w-42 md:h-25 md:max-w-48 lg:h-28 lg:max-w-54 xl:h-32 xl:max-w-60"
          />
        </div>
      </div>
    </div>
  );
});

interface CueLaneProps {
  activeCues: readonly KeyPoseCue[];
  cueRunKey: number;
  videoAspectRatio?: number;
  isPlaying: boolean;
  getPlaybackTime: () => number;
  registerCueSync: (listener: CueSyncListener) => () => void;
  registerHitZonePulse: (listener: () => void) => () => void;
}

/**
 * Lower-right Cue Lane overlay (shared by Play Stage and Studio Preview)
 * containing a guide rail, cyan/fuchsia Hit-Zone ring with arrival pulse,
 * and compositor-animated aspect-preserving inline SVG Key Pose Cues.
 */
export const CueLane = memo(function CueLane({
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
      className="pointer-events-none absolute inset-x-0 bottom-3 z-20 h-22 select-none sm:bottom-4 sm:h-24 md:h-27 lg:h-30 xl:h-34"
    >
      {/* Runway span: centered Hit-Zone below md, extending into a longer right-side runway from md up */}
      <div className="absolute inset-y-0 right-4 left-1/2 sm:right-6 md:right-6 md:left-[62%] lg:right-[5%] lg:left-[64%] xl:right-[6%] xl:left-[66%] xl:max-w-[32rem]">
        <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-cyan-400/60 via-fuchsia-400/30 to-transparent" />

        <div
          ref={hitZonePulseRef}
          data-cue-hit-zone-pulse="true"
          className={`pointer-events-none absolute inset-y-0 left-0 ${HIT_ZONE_WIDTH_CLASS} origin-bottom -translate-x-1/2 bg-gradient-to-t from-cyan-400/55 via-fuchsia-500/25 to-transparent opacity-0 will-change-[transform,opacity]`}
        />

        <div
          data-cue-hit-zone="true"
          className={`absolute bottom-0 left-0 h-1 ${HIT_ZONE_WIDTH_CLASS} -translate-x-1/2 rounded-full bg-gradient-to-r from-cyan-300/60 via-cyan-300 to-fuchsia-400/70 shadow-[0_0_16px_rgba(34,211,238,0.6),0_0_8px_rgba(217,70,239,0.4)] sm:h-1.5`}
        />

        {activeCues.map((cue) => (
          <KeyPoseCueItem
            key={`${cueRunKey}-${cue.index}`}
            pose={cue.pose}
            cueIndex={cue.index}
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
});
