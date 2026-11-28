export type PlayStageStatus = "pre-play" | "playing" | "paused" | "complete";

export const INITIAL_PLAY_STAGE_STATUS: PlayStageStatus = "pre-play";

export type PlayStageEvent =
  | "PLAY_START"
  | "PAUSE_REQUEST"
  | "RESUME_REQUEST"
  | "RESTART_REQUEST"
  | "SCRUB"
  | "TRACK_COMPLETE"
  | "RESET";

/**
 * Transitions the Play Stage session status in response to playback and Player events.
 */
export function transitionPlayStageSession(
  status: PlayStageStatus,
  event: PlayStageEvent,
): PlayStageStatus {
  switch (event) {
    case "PLAY_START":
    case "RESTART_REQUEST":
      return "playing";
    case "PAUSE_REQUEST":
      return status === "playing" ? "paused" : status;
    case "RESUME_REQUEST":
      return status === "paused" ? "playing" : status;
    case "SCRUB":
      return status === "complete" ? "pre-play" : status;
    case "TRACK_COMPLETE":
      return status === "playing" ? "complete" : status;
    case "RESET":
      return "pre-play";
  }
}

function clampMusicVolume(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

/**
 * Converts a 0–100 settings store `musicVolume` and `muted` flag to a normalized `0–1` player gain.
 */
export function musicVolumeToGain(musicVolume: number, muted: boolean): number {
  if (muted) return 0;
  return clampMusicVolume(musicVolume) / 100;
}

/**
 * Computes the next `musicVolume` and `muted` settings patch when the Player adjusts volume.
 */
export function resolveVolumeChange(
  nextVolume: number,
  currentlyMuted: boolean,
): { musicVolume: number; muted: boolean } {
  const musicVolume = clampMusicVolume(nextVolume);
  return {
    musicVolume,
    muted: musicVolume > 0 && currentlyMuted ? false : currentlyMuted,
  };
}
