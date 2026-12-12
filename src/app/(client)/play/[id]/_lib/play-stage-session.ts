import type { StageAtmosphereMode } from "@/components/stage-floor";
import type { ModelVariant } from "@/stores/useMoveNetStore";

export type { StageAtmosphereMode };

export type PlayStageStatus =
  | "pre-play"
  | "framing"
  | "countdown"
  | "playing"
  | "paused"
  | "complete";

export type CountdownReturnStatus = "pre-play" | "paused";

export interface PlayStageSession {
  status: PlayStageStatus;
  countdownReturnTo: CountdownReturnStatus;
  isMenuOpen: boolean;
}

export const INITIAL_PLAY_STAGE_SESSION: PlayStageSession = {
  status: "pre-play",
  countdownReturnTo: "pre-play",
  isMenuOpen: false,
};

export const PLAY_COUNTDOWN_SECONDS = 3;

export type PlayStageEvent =
  | "PLAY_REQUEST"
  | "PLAY_START"
  | "FRAMING_COMPLETE"
  | "FRAMING_SKIP"
  | "FRAMING_CANCEL"
  | "CAMERA_DISCONNECT"
  | "PAUSE_REQUEST"
  | "MENU_OPEN"
  | "MENU_CLOSE"
  | "RESUME_REQUEST"
  | "RESTART_REQUEST"
  | "REPLAY_REQUEST"
  | "COUNTDOWN_COMPLETE"
  | "COUNTDOWN_CANCEL"
  | "SCRUB"
  | "TRACK_COMPLETE"
  | "RESET";

export interface PlayStageTransitionContext {
  cameraMode?: PlayStageCameraMode;
}

/**
 * Transitions the Play Stage session state in response to playback, framing, countdown, and Player events.
 */
export function transitionPlayStageSession(
  session: PlayStageSession,
  event: PlayStageEvent,
  context?: PlayStageTransitionContext,
): PlayStageSession {
  switch (event) {
    case "PLAY_REQUEST": {
      if (session.status !== "pre-play") {
        return session;
      }
      if (context?.cameraMode === "preparing") {
        return session;
      }
      return {
        status: context?.cameraMode === "ready" ? "framing" : "playing",
        countdownReturnTo: "pre-play",
        isMenuOpen: false,
      };
    }
    case "FRAMING_COMPLETE":
    case "FRAMING_SKIP":
      return session.status === "framing"
        ? {
            status: "playing",
            countdownReturnTo: "pre-play",
            isMenuOpen: false,
          }
        : session;
    case "FRAMING_CANCEL":
    case "CAMERA_DISCONNECT":
      return session.status === "framing"
        ? {
            status: "pre-play",
            countdownReturnTo: "pre-play",
            isMenuOpen: false,
          }
        : session;
    case "RESUME_REQUEST":
      return session.status === "paused"
        ? {
            status: "countdown",
            countdownReturnTo: "paused",
            isMenuOpen: false,
          }
        : session;
    case "RESTART_REQUEST":
      if (
        session.status === "paused" ||
        session.status === "complete" ||
        session.status === "playing"
      ) {
        return {
          status: "pre-play",
          countdownReturnTo: "pre-play",
          isMenuOpen: false,
        };
      }
      return session;
    case "REPLAY_REQUEST":
      return session.status === "complete"
        ? {
            status: "pre-play",
            countdownReturnTo: "pre-play",
            isMenuOpen: false,
          }
        : session;
    case "COUNTDOWN_COMPLETE":
      return session.status === "countdown"
        ? {
            status: "playing",
            countdownReturnTo: "pre-play",
            isMenuOpen: false,
          }
        : session;
    case "COUNTDOWN_CANCEL":
      return session.status === "countdown"
        ? {
            status: session.countdownReturnTo,
            countdownReturnTo: "pre-play",
            isMenuOpen: session.countdownReturnTo === "paused",
          }
        : session;
    case "PLAY_START":
      return {
        status: "playing",
        countdownReturnTo: "pre-play",
        isMenuOpen: false,
      };
    case "PAUSE_REQUEST":
      if (session.status === "playing") {
        return {
          status: "paused",
          countdownReturnTo: "pre-play",
          isMenuOpen: true,
        };
      }
      if (session.status === "countdown") {
        return {
          status: session.countdownReturnTo,
          countdownReturnTo: "pre-play",
          isMenuOpen: session.countdownReturnTo === "paused",
        };
      }
      return session;
    case "MENU_OPEN":
      if (session.status === "playing") {
        return {
          status: "paused",
          countdownReturnTo: "pre-play",
          isMenuOpen: true,
        };
      }
      if (session.status === "pre-play" || session.status === "paused") {
        return {
          ...session,
          isMenuOpen: true,
        };
      }
      return session;
    case "MENU_CLOSE":
      if (!session.isMenuOpen) {
        return session;
      }
      return {
        ...session,
        isMenuOpen: false,
      };
    case "SCRUB":
      if (session.status === "complete" || session.status === "framing") {
        return {
          status: "pre-play",
          countdownReturnTo: "pre-play",
          isMenuOpen: false,
        };
      }
      if (session.status === "countdown") {
        return {
          status: session.countdownReturnTo,
          countdownReturnTo: "pre-play",
          isMenuOpen: session.countdownReturnTo === "paused",
        };
      }
      return session;
    case "TRACK_COMPLETE":
      return session.status === "playing"
        ? {
            status: "complete",
            countdownReturnTo: "pre-play",
            isMenuOpen: false,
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
 * on the Play Stage (`hasStream && isWebcamEnabled`), hiding it only when no webcam is active.
 */
export function isCameraMonitorVisible({
  hasStream,
  isWebcamEnabled,
}: CameraMonitorVisibilityInputs): boolean {
  return hasStream && isWebcamEnabled;
}

export type CameraReadiness = "ready" | "unavailable";

export type MoveNetReadiness = "loading" | "ready" | "unavailable";

export interface MoveNetReadinessInputs {
  isModelLoading: boolean;
  isModelReady: boolean;
}

export type StageSetupRetryAction =
  | "enable-camera"
  | "retry-model"
  | "retry-setup"
  | null;

const CAMERA_READINESS_LABELS: Record<CameraReadiness, string> = {
  ready: "Camera Ready",
  unavailable: "Camera Unavailable",
};

const MOVENET_READINESS_LABELS: Record<MoveNetReadiness, string> = {
  loading: "Loading Model...",
  ready: "MoveNet Ready",
  unavailable: "MoveNet Unavailable",
};

const STAGE_SETUP_RETRY_LABELS: Record<
  Exclude<StageSetupRetryAction, null>,
  string
> = {
  "enable-camera": "Enable Camera",
  "retry-model": "Retry Model",
  "retry-setup": "Retry Setup",
};

/**
 * Derives independent Camera readiness (`ready` vs `unavailable`) for Pre-Play status UI.
 */
export function resolveCameraReadiness(
  inputs: CameraMonitorVisibilityInputs,
): CameraReadiness {
  return isCameraMonitorVisible(inputs) ? "ready" : "unavailable";
}

/**
 * Returns the Pre-Play status label for the resolved Camera readiness state.
 */
export function getCameraReadinessLabel(status: CameraReadiness): string {
  return CAMERA_READINESS_LABELS[status];
}

/**
 * Derives independent MoveNet readiness (`loading`, `ready`, or `unavailable`).
 */
export function resolveMoveNetReadiness({
  isModelLoading,
  isModelReady,
}: MoveNetReadinessInputs): MoveNetReadiness {
  if (isModelLoading) return "loading";
  return isModelReady ? "ready" : "unavailable";
}

/**
 * Returns the Pre-Play status label for the resolved MoveNet readiness state.
 */
export function getMoveNetReadinessLabel(status: MoveNetReadiness): string {
  return MOVENET_READINESS_LABELS[status];
}

/**
 * Selects the targeted retry action based on which Play Stage setup dependency failed.
 */
export function resolveStageSetupRetryAction(
  camera: CameraReadiness,
  moveNet: MoveNetReadiness,
): StageSetupRetryAction {
  if (camera === "unavailable" && moveNet === "unavailable") {
    return "retry-setup";
  }
  if (camera === "unavailable") {
    return "enable-camera";
  }
  if (moveNet === "unavailable") {
    return "retry-model";
  }
  return null;
}

/**
 * Returns the button label for a targeted Play Stage setup retry action.
 */
export function getStageSetupRetryLabel(
  action: Exclude<StageSetupRetryAction, null>,
): string {
  return STAGE_SETUP_RETRY_LABELS[action];
}

/**
 * Returns `true` when the lower-right Cue Lane should be visible on the Play Stage
 * across every `PlayStageStatus`, including in Practice Mode without a camera.
 */
export function isCueLaneVisible(status: PlayStageStatus): boolean {
  switch (status) {
    case "pre-play":
    case "framing":
    case "countdown":
    case "playing":
    case "paused":
    case "complete":
      return true;
  }
}

export interface PlayStageMenuDisabledInputs {
  isStageReady: boolean;
  hasStageError: boolean;
  status: PlayStageStatus;
}

/**
 * Returns `true` when the top HUD Menu/Pause control must be disabled
 * (while loading, errored, during Body Framing, countdown, or completion).
 */
export function isPlayStageMenuDisabled({
  isStageReady,
  hasStageError,
  status,
}: PlayStageMenuDisabledInputs): boolean {
  return (
    !isStageReady ||
    hasStageError ||
    status === "framing" ||
    status === "countdown" ||
    status === "complete"
  );
}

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
    case "framing":
    case "countdown":
    case "complete":
      return "idle";
  }
}

export interface StageLoadingInputs {
  choreographyLoading: boolean;
  videoReady: boolean;
  modelSetupSettled: boolean;
  cameraSetupSettled: boolean;
}

/**
 * Resolves the current Play Stage loading message across Track assets,
 * MoveNet model initialization, and camera permission setup.
 */
export function resolveStageLoadingMessage({
  choreographyLoading,
  videoReady,
  modelSetupSettled,
  cameraSetupSettled,
}: StageLoadingInputs): string {
  if (choreographyLoading || !videoReady) {
    return "Loading Track Assets...";
  }
  if (!modelSetupSettled) {
    return "Loading Pose Model...";
  }
  if (!cameraSetupSettled) {
    return "Requesting Camera Permission...";
  }
  return "Preparing Play Stage...";
}
