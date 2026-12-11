"use client";

import { useCallback, useRef, useState } from "react";
import {
  getActiveKeyPoseCues,
  KEY_POSE_EXIT_SEC,
  KEY_POSE_LEAD_IN_SEC,
  type KeyPoseCue,
  type VideoKeyPose,
} from "@/lib/choreography";
import {
  hasCueArrivalCrossing,
  haveSameActiveCueIndices,
} from "@/lib/cue-lane";

export type CueSyncListener = (
  playbackTimeSec: number,
  forceSync?: boolean,
) => void;

export interface SyncCuesOptions {
  /** Emit Hit-Zone arrival pulse and soft drift-sync ticks during playback. */
  emitPlaybackSync?: boolean;
}

const EMPTY_CUES: KeyPoseCue[] = [];

/**
 * Shared Cue Lane synchronization controller for Play Stage and Studio Preview.
 * Tracks active Key Pose Cues, Hit-Zone arrival pulses, and WAAPI drift listeners.
 */
export function useCueLaneSync(getPlaybackTime: () => number) {
  const activeCuesRef = useRef<KeyPoseCue[]>(EMPTY_CUES);
  const prevPlayingCuesRef = useRef<KeyPoseCue[]>(EMPTY_CUES);
  const [activeCues, setActiveCues] = useState<KeyPoseCue[]>(EMPTY_CUES);
  const [cueRunKey, setCueRunKey] = useState(0);
  const cueSyncListenersRef = useRef(new Set<CueSyncListener>());
  const hitZonePulseListenersRef = useRef(new Set<() => void>());

  const syncCuesAtTime = useCallback(
    (
      timeSec: number,
      keyPoses: readonly VideoKeyPose[] | undefined,
      options?: SyncCuesOptions,
    ): KeyPoseCue[] => {
      const nextCues =
        keyPoses && keyPoses.length > 0
          ? getActiveKeyPoseCues(
              keyPoses,
              timeSec,
              KEY_POSE_LEAD_IN_SEC,
              KEY_POSE_EXIT_SEC,
            )
          : EMPTY_CUES;

      if (!haveSameActiveCueIndices(activeCuesRef.current, nextCues)) {
        activeCuesRef.current = nextCues;
        setActiveCues(nextCues);
      }

      const emitPlaybackSync = Boolean(options?.emitPlaybackSync);
      if (emitPlaybackSync) {
        if (hasCueArrivalCrossing(prevPlayingCuesRef.current, nextCues)) {
          for (const triggerPulse of hitZonePulseListenersRef.current) {
            triggerPulse();
          }
        }
        prevPlayingCuesRef.current = nextCues;
      } else {
        prevPlayingCuesRef.current = EMPTY_CUES;
      }

      // Sync WAAPI cue positions on both playback ticks (soft drift check) and
      // paused/scrub ticks (force exact snap).
      for (const syncCue of cueSyncListenersRef.current) {
        syncCue(timeSec, !emitPlaybackSync);
      }

      return nextCues;
    },
    [],
  );

  const clearActiveCues = useCallback(() => {
    prevPlayingCuesRef.current = EMPTY_CUES;
    if (activeCuesRef.current.length > 0) {
      activeCuesRef.current = EMPTY_CUES;
      setActiveCues(EMPTY_CUES);
    }
  }, []);

  const resetCueCrossing = useCallback(() => {
    prevPlayingCuesRef.current = EMPTY_CUES;
  }, []);

  const resetCueRun = useCallback(() => {
    clearActiveCues();
    setCueRunKey((prev) => prev + 1);
  }, [clearActiveCues]);

  const registerCueSync = useCallback((listener: CueSyncListener) => {
    cueSyncListenersRef.current.add(listener);
    return () => {
      cueSyncListenersRef.current.delete(listener);
    };
  }, []);

  const registerHitZonePulse = useCallback((listener: () => void) => {
    hitZonePulseListenersRef.current.add(listener);
    return () => {
      hitZonePulseListenersRef.current.delete(listener);
    };
  }, []);

  return {
    activeCues,
    cueRunKey,
    getPlaybackTime,
    syncCuesAtTime,
    clearActiveCues,
    resetCueCrossing,
    resetCueRun,
    registerCueSync,
    registerHitZonePulse,
  };
}
