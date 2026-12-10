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

export interface SyncCuesOptions {
  /** Emit Hit-Zone arrival pulse and WAAPI drift-sync ticks during playback. */
  emitPlaybackSync?: boolean;
}

/**
 * Shared Cue Lane synchronization controller for Play Stage and Studio Preview.
 * Tracks active Key Pose Cues, Hit-Zone arrival pulses, and WAAPI drift listeners.
 */
export function useCueLaneSync(getPlaybackTime: () => number) {
  const activeCuesRef = useRef<KeyPoseCue[]>([]);
  const prevPlayingCuesRef = useRef<KeyPoseCue[]>([]);
  const [activeCues, setActiveCues] = useState<KeyPoseCue[]>([]);
  const [cueRunKey, setCueRunKey] = useState(0);
  const cueSyncListenersRef = useRef(
    new Set<(playbackTimeSec: number) => void>(),
  );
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
          : [];

      if (!haveSameActiveCueIndices(activeCuesRef.current, nextCues)) {
        activeCuesRef.current = nextCues;
        setActiveCues(nextCues);
      }

      if (options?.emitPlaybackSync) {
        if (hasCueArrivalCrossing(prevPlayingCuesRef.current, nextCues)) {
          for (const triggerPulse of hitZonePulseListenersRef.current) {
            triggerPulse();
          }
        }
        prevPlayingCuesRef.current = nextCues;
        for (const syncCue of cueSyncListenersRef.current) {
          syncCue(timeSec);
        }
      } else {
        prevPlayingCuesRef.current = [];
      }

      return nextCues;
    },
    [],
  );

  const clearActiveCues = useCallback(() => {
    prevPlayingCuesRef.current = [];
    if (activeCuesRef.current.length > 0) {
      activeCuesRef.current = [];
      setActiveCues([]);
    }
  }, []);

  const resetCueCrossing = useCallback(() => {
    prevPlayingCuesRef.current = [];
  }, []);

  const resetCueRun = useCallback(() => {
    clearActiveCues();
    setCueRunKey((prev) => prev + 1);
  }, [clearActiveCues]);

  const registerCueSync = useCallback(
    (listener: (playbackTimeSec: number) => void) => {
      cueSyncListenersRef.current.add(listener);
      return () => {
        cueSyncListenersRef.current.delete(listener);
      };
    },
    [],
  );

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
