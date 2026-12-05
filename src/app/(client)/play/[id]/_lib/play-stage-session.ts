import type { ModelVariant } from "@/stores/useMoveNetStore";

export type PlayStageStatus =
  | "pre-play"
  | "countdown"
  | "playing"
  | "paused"
  | "complete";

export type CountdownReturnStatus = "pre-play" | "paused";

export interface PlayStageSession {
  status: PlayStageStatus;
  countdownReturnTo: CountdownReturnStatus;
  isSettingsOpen: boolean;
}

export const INITIAL_PLAY_STAGE_SESSION: PlayStageSession = {
  status: "pre-play",
  countdownReturnTo: "pre-play",
  isSettingsOpen: false,
};

export const PLAY_COUNTDOWN_SECONDS = 3;

export type PlayStageEvent =
  | "PLAY_REQUEST"
  | "PLAY_START"
  | "PAUSE_REQUEST"
  | "SETTINGS_OPEN"
  | "SETTINGS_CLOSE"
  | "RESUME_REQUEST"
  | "RESTART_REQUEST"
  | "REPLAY_REQUEST"
  | "COUNTDOWN_COMPLETE"
  | "COUNTDOWN_CANCEL"
  | "SCRUB"
  | "TRACK_COMPLETE"
  | "RESET";

/**
 * Transitions the Play Stage session state in response to playback, countdown, and Player events.
 */
export function transitionPlayStageSession(
  session: PlayStageSession,
  event: PlayStageEvent,
): PlayStageSession {
  switch (event) {
    case "PLAY_REQUEST":
      return session.status === "pre-play"
        ? {
            status: "countdown",
            countdownReturnTo: "pre-play",
            isSettingsOpen: false,
          }
        : session;
    case "RESUME_REQUEST":
      return session.status === "paused"
        ? {
            status: "countdown",
            countdownReturnTo: "paused",
            isSettingsOpen: false,
          }
        : session;
    case "RESTART_REQUEST":
      if (
        session.status === "paused" ||
        session.status === "complete" ||
        session.status === "playing"
      ) {
        return {
          status: "countdown",
          countdownReturnTo: "pre-play",
          isSettingsOpen: false,
        };
      }
      return session;
    case "REPLAY_REQUEST":
      return session.status === "complete"
        ? {
            status: "pre-play",
            countdownReturnTo: "pre-play",
            isSettingsOpen: false,
          }
        : session;
    case "COUNTDOWN_COMPLETE":
      return session.status === "countdown"
        ? {
            status: "playing",
            countdownReturnTo: "pre-play",
            isSettingsOpen: false,
          }
        : session;
    case "COUNTDOWN_CANCEL":
      return session.status === "countdown"
        ? {
            status: session.countdownReturnTo,
            countdownReturnTo: "pre-play",
            isSettingsOpen: session.isSettingsOpen,
          }
        : session;
    case "PLAY_START":
      return {
        status: "playing",
        countdownReturnTo: "pre-play",
        isSettingsOpen: false,
      };
    case "PAUSE_REQUEST":
      if (session.status === "playing") {
        return {
          status: "paused",
          countdownReturnTo: "pre-play",
          isSettingsOpen: false,
        };
      }
      if (session.status === "countdown") {
        return {
          status: session.countdownReturnTo,
          countdownReturnTo: "pre-play",
          isSettingsOpen: false,
        };
      }
      return session;
    case "SETTINGS_OPEN":
      if (session.status === "playing") {
        return {
          status: "paused",
          countdownReturnTo: "pre-play",
          isSettingsOpen: true,
        };
      }
      if (session.status === "countdown") {
        return {
          status: session.countdownReturnTo,
          countdownReturnTo: "pre-play",
          isSettingsOpen: true,
        };
      }
      return { ...session, isSettingsOpen: true };
    case "SETTINGS_CLOSE":
      return session.isSettingsOpen
        ? { ...session, isSettingsOpen: false }
        : session;
    case "SCRUB":
      if (session.status === "complete") {
        return {
          status: "pre-play",
          countdownReturnTo: "pre-play",
          isSettingsOpen: false,
        };
      }
      if (session.status === "countdown") {
        return {
          status: session.countdownReturnTo,
          countdownReturnTo: "pre-play",
          isSettingsOpen: session.isSettingsOpen,
        };
      }
      return session;
    case "TRACK_COMPLETE":
      return session.status === "playing"
        ? {
            status: "complete",
            countdownReturnTo: "pre-play",
            isSettingsOpen: false,
          }
        : session;
    case "RESET":
      return INITIAL_PLAY_STAGE_SESSION;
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

export type PlayStageCameraMode = "preparing" | "ready" | "practice";

export interface StageCameraInputs {
  setupSettled: boolean;
  hasStream: boolean;
  isWebcamEnabled: boolean;
  isModelReady: boolean;
}

/**
 * Resolves the persisted MoveNet preference to a concrete model variant,
 * defaulting to `"lightning"` when unset.
 */
export function resolveMoveNetVariant(
  moveNetModel: ModelVariant | null | undefined,
): ModelVariant {
  return moveNetModel ?? "lightning";
}

/**
 * Derives whether Play Stage camera pose detection is still preparing,
 * ready for live scoring, or in Practice Mode fallback.
 */
export function resolvePlayStageCameraMode({
  setupSettled,
  hasStream,
  isWebcamEnabled,
  isModelReady,
}: StageCameraInputs): PlayStageCameraMode {
  if (!setupSettled) return "preparing";
  if (isCameraMonitorVisible({ hasStream, isWebcamEnabled }) && isModelReady) {
    return "ready";
  }
  return "practice";
}

/**
 * Returns the compact Pre-Play status label for the resolved camera mode.
 */
export function getCameraStatusLabel(
  mode: Exclude<PlayStageCameraMode, "preparing">,
): string {
  return mode === "ready" ? "Camera Ready" : "Practice Mode — No Score";
}

export interface CameraMonitorVisibilityInputs {
  hasStream: boolean;
  isWebcamEnabled: boolean;
}

/**
 * Returns `true` when the bottom-left Camera Monitor should be visible
 * on the Play Stage (`hasStream && isWebcamEnabled`), hiding it in Practice Mode.
 */
export function isCameraMonitorVisible({
  hasStream,
  isWebcamEnabled,
}: CameraMonitorVisibilityInputs): boolean {
  return hasStream && isWebcamEnabled;
}

/**
 * Returns `true` when the lower-right Cue Lane should be visible on the Play Stage
 * (`countdown`, `playing`, `paused`), including in Practice Mode without a camera.
 */
export function isCueLaneVisible(status: PlayStageStatus): boolean {
  switch (status) {
    case "countdown":
    case "playing":
    case "paused":
      return true;
    case "pre-play":
    case "complete":
      return false;
  }
}

export type StageAtmosphereMode = "idle" | "playing" | "paused";

/**
 * Derives the CSS Stage Floor and Stage Lighting atmosphere mode from `PlayStageStatus`
 * so animations stay calm when idle or paused and pulse with higher energy during playback.
 */
export function resolveStageAtmosphereMode(
  status: PlayStageStatus,
): StageAtmosphereMode {
  switch (status) {
    case "playing":
      return "playing";
    case "paused":
      return "paused";
    case "pre-play":
    case "countdown":
    case "complete":
      return "idle";
  }
}

export interface StageLoadingInputs {
  choreographyLoading: boolean;
  audioReady: boolean;
  modelSetupSettled: boolean;
  cameraSetupSettled: boolean;
}

/**
 * Resolves the current Play Stage loading message across Track assets,
 * MoveNet model initialization, and camera permission setup.
 */
export function resolveStageLoadingMessage({
  choreographyLoading,
  audioReady,
  modelSetupSettled,
  cameraSetupSettled,
}: StageLoadingInputs): string {
  if (choreographyLoading || !audioReady) {
    return "Loading Assets...";
  }
  if (!modelSetupSettled) {
    return "Loading Pose Model...";
  }
  if (!cameraSetupSettled) {
    return "Requesting Camera Permission...";
  }
  return "Preparing Play Stage...";
}
