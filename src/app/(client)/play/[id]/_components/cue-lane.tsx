"use client";

import { useEffect, useMemo, useRef } from "react";
import { KEY_POSE_LEAD_IN_SEC, type KeyPoseCue } from "@/lib/choreography";
import {
  CUE_ARRIVAL_OFFSET,
  CUE_TOTAL_DURATION_MS,
  projectCueSkeleton,
} from "../_lib/cue-lane";

const CUE_TRAVEL_KEYFRAMES: Keyframe[] = [
  { transform: "translate3d(100%, 0, 0)", offset: 0 },
  { transform: "translate3d(0%, 0, 0)", offset: CUE_ARRIVAL_OFFSET },
  { transform: "translate3d(0%, 0, 0)", offset: 1 },
];

const CUE_FADE_KEYFRAMES: Keyframe[] = [
  { opacity: 0, offset: 0 },
  { opacity: 1, offset: 0.12 },
  { opacity: 1, offset: CUE_ARRIVAL_OFFSET },
  { opacity: 0, offset: 1 },
];

const CUE_ANIMATION_OPTIONS: KeyframeAnimationOptions = {
  duration: CUE_TOTAL_DURATION_MS,
  easing: "linear",
  fill: "forwards",
};

interface KeyPoseCueItemProps {
  cue: KeyPoseCue;
  isPlaying: boolean;
  getPlaybackTime: () => number;
}

function KeyPoseCueItem({
  cue,
  isPlaying,
  getPlaybackTime,
}: KeyPoseCueItemProps) {
  const travelRef = useRef<HTMLDivElement | null>(null);
  const fadeRef = useRef<HTMLDivElement | null>(null);
  const animationsRef = useRef<Animation[]>([]);

  const projection = useMemo(
    () => projectCueSkeleton(cue.pose.keypoints),
    [cue.pose.keypoints],
  );

  // Create compositor-thread WAAPI animations once on mount and cancel on unmount
  useEffect(() => {
    const travelEl = travelRef.current;
    const fadeEl = fadeRef.current;
    if (
      !travelEl ||
      !fadeEl ||
      typeof travelEl.animate !== "function" ||
      typeof fadeEl.animate !== "function"
    ) {
      return;
    }

    const elapsedMs =
      (getPlaybackTime() - (cue.pose.audioTimestamp - KEY_POSE_LEAD_IN_SEC)) *
      1000;
    const initialOffsetMs = Number.isFinite(elapsedMs)
      ? Math.max(0, Math.min(CUE_TOTAL_DURATION_MS, elapsedMs))
      : 0;

    const travelAnim = travelEl.animate(
      CUE_TRAVEL_KEYFRAMES,
      CUE_ANIMATION_OPTIONS,
    );
    const fadeAnim = fadeEl.animate(CUE_FADE_KEYFRAMES, CUE_ANIMATION_OPTIONS);

    travelAnim.currentTime = initialOffsetMs;
    fadeAnim.currentTime = initialOffsetMs;

    animationsRef.current = [travelAnim, fadeAnim];

    return () => {
      for (const anim of animationsRef.current) {
        anim.cancel();
      }
      animationsRef.current = [];
    };
  }, [cue.pose.audioTimestamp, getPlaybackTime]);

  useEffect(() => {
    for (const anim of animationsRef.current) {
      if (isPlaying) {
        anim.play();
      } else {
        anim.pause();
      }
    }
  }, [isPlaying]);

  return (
    <div
      ref={travelRef}
      data-cue-index={cue.index}
      className="pointer-events-none absolute inset-0 will-change-transform"
    >
      <div className="absolute top-1/2 left-0 -translate-x-1/2 -translate-y-1/2">
        <div ref={fadeRef} className="will-change-[opacity]">
          <svg
            viewBox={projection.viewBox}
            aria-hidden="true"
            className="block aspect-[4/3] w-14 overflow-visible sm:w-16"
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
  isPlaying: boolean;
  getPlaybackTime: () => number;
}

/**
 * Lower-right Play Stage Cue Lane overlay containing a subtle guide rail,
 * neutral cyan/fuchsia Hit-Zone ring, and compositor-animated 4:3 inline SVG
 * Key Pose Cues.
 */
export function CueLane({
  activeCues,
  isPlaying,
  getPlaybackTime,
}: CueLaneProps) {
  return (
    <div
      aria-hidden="true"
      data-cue-lane="true"
      className="pointer-events-none absolute inset-x-0 bottom-3 z-20 h-20 select-none sm:bottom-4 sm:h-24"
    >
      {/* Runway span: left edge aligns with Hit-Zone center (0%), right edge with cue spawn (100%) */}
      <div className="absolute inset-y-0 right-9 left-[max(47%,11rem)] sm:right-12 sm:left-[max(45%,14.5rem)] md:left-[75%]">
        <div className="absolute top-1/2 right-[-1.5rem] left-0 h-px -translate-y-1/2 bg-gradient-to-r from-cyan-400/50 via-fuchsia-400/25 to-transparent" />

        <div
          data-cue-hit-zone="true"
          className="absolute top-1/2 left-0 size-12 -translate-x-1/2 -translate-y-1/2 rounded-full border border-cyan-300/65 bg-cyan-400/[0.04] shadow-[0_0_16px_rgba(34,211,238,0.28),inset_0_0_10px_rgba(217,70,239,0.18)] sm:size-14"
        >
          <div className="absolute inset-1.5 rounded-full border border-fuchsia-400/45" />
        </div>

        {activeCues.map((cue) => (
          <KeyPoseCueItem
            key={cue.index}
            cue={cue}
            isPlaying={isPlaying}
            getPlaybackTime={getPlaybackTime}
          />
        ))}
      </div>
    </div>
  );
}
