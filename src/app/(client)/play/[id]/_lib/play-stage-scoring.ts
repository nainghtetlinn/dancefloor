import type { KeyPose } from "@/app/admin/_lib/useRecordingStore";
import type { Keypoints } from "@/stores/useMoveNetStore";
import {
  type ComparePosesOptions,
  clampPoseScore,
  comparePoses,
  type PoseJudgment,
  scoreToPoseJudgment,
} from "./pose-comparison";

export const EVALUATION_WINDOW_HALF_WIDTH_SEC = 0.1;
export const POSE_JUDGMENT_POPUP_DURATION_SEC = 0.75;

export interface PoseJudgmentPopup {
  keyPoseIndex: number;
  score: number;
  judgment: PoseJudgment;
  emittedAtTime: number;
}

export interface PlayStageScoringState {
  finalizedScores: Record<number, number>;
  activePeaks: Record<number, number>;
  skippedIndices: Record<number, boolean>;
  activePopups: PoseJudgmentPopup[];
}

/**
 * Creates a clean initial scoring state for a Play Stage run.
 */
export function createInitialScoringState(): PlayStageScoringState {
  return {
    finalizedScores: {},
    activePeaks: {},
    skippedIndices: {},
    activePopups: [],
  };
}

/**
 * Returns `true` when `time` falls within `[keyPoseTimestamp - 100ms, keyPoseTimestamp + 100ms]`.
 */
export function isInsideEvaluationWindow(
  keyPoseTimestamp: number,
  time: number,
): boolean {
  return (
    time >= keyPoseTimestamp - EVALUATION_WINDOW_HALF_WIDTH_SEC &&
    time <= keyPoseTimestamp + EVALUATION_WINDOW_HALF_WIDTH_SEC
  );
}

/**
 * Returns `true` when `time` intersects at least one unfinalized, unskipped
 * Key Pose Evaluation Window (`[t - 100ms, t + 100ms]`).
 */
export function hasActiveEvaluationWindow(
  state: PlayStageScoringState,
  keyPoses: readonly KeyPose[],
  time: number,
): boolean {
  for (let i = 0; i < keyPoses.length; i++) {
    if (state.finalizedScores[i] !== undefined || state.skippedIndices[i]) {
      continue;
    }
    if (isInsideEvaluationWindow(keyPoses[i].audioTimestamp, time)) {
      return true;
    }
  }
  return false;
}

/**
 * Evaluates a detected Player frame against all unfinalized Key Poses whose
 * Evaluation Window contains `detectedAtTime`, updating independent peak Pose Scores.
 */
export function recordPoseDetectionFrame(
  state: PlayStageScoringState,
  keyPoses: readonly KeyPose[],
  detectedAtTime: number,
  playerKeypoints: Keypoints | null,
  options: ComparePosesOptions,
): PlayStageScoringState {
  if (!playerKeypoints || playerKeypoints.length === 0) {
    return state;
  }

  let nextActivePeaks: Record<number, number> | null = null;

  for (let i = 0; i < keyPoses.length; i++) {
    if (state.finalizedScores[i] !== undefined || state.skippedIndices[i]) {
      continue;
    }
    if (!isInsideEvaluationWindow(keyPoses[i].audioTimestamp, detectedAtTime)) {
      continue;
    }

    const score = comparePoses(playerKeypoints, keyPoses[i].keypoints, options);
    const prevPeak = state.activePeaks[i];
    const nextPeak = prevPeak === undefined ? score : Math.max(prevPeak, score);

    if (prevPeak === undefined || nextPeak !== prevPeak) {
      if (!nextActivePeaks) {
        nextActivePeaks = { ...state.activePeaks };
      }
      nextActivePeaks[i] = nextPeak;
    }
  }

  if (!nextActivePeaks) {
    return state;
  }

  return {
    ...state,
    activePeaks: nextActivePeaks,
  };
}

/**
 * Advances playback scoring to `currentTime`, finalizing any Evaluation Windows
 * that have closed past `t + 100ms` (unless an in-flight detection captured inside
 * that window is still pending), emitting Pose Judgment pop-ups, and pruning expired pop-ups.
 */
export function advanceScoringPlayback(
  state: PlayStageScoringState,
  keyPoses: readonly KeyPose[],
  currentTime: number,
  pendingSampleTime: number | null = null,
): PlayStageScoringState {
  const keptPopups = state.activePopups.filter(
    (popup) =>
      currentTime >= popup.emittedAtTime &&
      currentTime - popup.emittedAtTime < POSE_JUDGMENT_POPUP_DURATION_SEC,
  );
  const popupsPruned = keptPopups.length !== state.activePopups.length;

  let nextFinalized: Record<number, number> | null = null;
  let nextActivePeaks: Record<number, number> | null = null;
  let newPopups: PoseJudgmentPopup[] | null = null;

  for (let i = 0; i < keyPoses.length; i++) {
    if (state.finalizedScores[i] !== undefined || state.skippedIndices[i]) {
      continue;
    }
    const windowEnd =
      keyPoses[i].audioTimestamp + EVALUATION_WINDOW_HALF_WIDTH_SEC;
    if (currentTime <= windowEnd) {
      continue;
    }
    if (
      pendingSampleTime !== null &&
      isInsideEvaluationWindow(keyPoses[i].audioTimestamp, pendingSampleTime)
    ) {
      continue;
    }

    const peakScore = clampPoseScore(state.activePeaks[i] ?? 0);
    if (!nextFinalized) nextFinalized = { ...state.finalizedScores };
    nextFinalized[i] = peakScore;

    if (state.activePeaks[i] !== undefined) {
      if (!nextActivePeaks) nextActivePeaks = { ...state.activePeaks };
      delete nextActivePeaks[i];
    }

    if (!newPopups) newPopups = [...keptPopups];
    newPopups.push({
      keyPoseIndex: i,
      score: peakScore,
      judgment: scoreToPoseJudgment(peakScore),
      emittedAtTime: currentTime,
    });
  }

  if (!nextFinalized && !popupsPruned) {
    return state;
  }

  return {
    ...state,
    finalizedScores: nextFinalized ?? state.finalizedScores,
    activePeaks: nextActivePeaks ?? state.activePeaks,
    activePopups: newPopups ?? keptPopups,
  };
}

/**
 * Finalizes any unskipped Key Poses up to `endTime` when Track playback finishes,
 * preserving active window peaks (for Key Poses right at Track Duration) while
 * pruning expired pop-ups.
 */
export function finalizeRemainingOnComplete(
  state: PlayStageScoringState,
  keyPoses: readonly KeyPose[],
  endTime: number,
): PlayStageScoringState {
  const nextFinalized: Record<number, number> = { ...state.finalizedScores };
  const keptPopups = state.activePopups.filter(
    (popup) =>
      endTime >= popup.emittedAtTime &&
      endTime - popup.emittedAtTime < POSE_JUDGMENT_POPUP_DURATION_SEC,
  );

  for (let i = 0; i < keyPoses.length; i++) {
    if (nextFinalized[i] !== undefined || state.skippedIndices[i]) {
      continue;
    }
    if (keyPoses[i].audioTimestamp <= endTime) {
      nextFinalized[i] = clampPoseScore(state.activePeaks[i] ?? 0);
    }
  }

  return {
    ...state,
    finalizedScores: nextFinalized,
    activePeaks: {},
    activePopups: keptPopups,
  };
}

/**
 * Synchronizes scoring state when the Player scrubs to `targetTime`:
 * clears scores/peaks for Key Poses at or after `targetTime`, marks Key Poses
 * skipped by a forward seek, and clears active pop-ups.
 */
export function scrubScoringState(
  state: PlayStageScoringState,
  keyPoses: readonly KeyPose[],
  targetTime: number,
): PlayStageScoringState {
  const nextFinalized: Record<number, number> = {};
  const nextSkipped: Record<number, boolean> = {};

  for (let i = 0; i < keyPoses.length; i++) {
    const t = keyPoses[i].audioTimestamp;
    if (t >= targetTime) {
      continue;
    }
    if (state.finalizedScores[i] !== undefined) {
      nextFinalized[i] = state.finalizedScores[i];
    } else if (
      state.skippedIndices[i] ||
      t + EVALUATION_WINDOW_HALF_WIDTH_SEC < targetTime
    ) {
      nextSkipped[i] = true;
    }
  }

  return {
    finalizedScores: nextFinalized,
    activePeaks: {},
    skippedIndices: nextSkipped,
    activePopups: [],
  };
}
