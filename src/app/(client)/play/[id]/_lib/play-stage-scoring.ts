import {
  type ComparePosesOptions,
  clampPoseScore,
  comparePoses,
  type PoseJudgment,
  scoreToPoseJudgment,
} from "@/app/(client)/_lib/pose-comparison";
import type { VideoKeyPose } from "@/lib/choreography";
import type { Keypoints } from "@/stores/useMoveNetStore";

export const EVALUATION_WINDOW_HALF_WIDTH_SEC = 0.1;
export const POSE_JUDGMENT_POPUP_DURATION_SEC = 0.75;

export const POSE_JUDGMENT_TIERS: readonly PoseJudgment[] = [
  "Perfect!",
  "Nice!",
  "Good!",
  "Okay!",
  "Miss!",
];

export type PoseJudgmentCounts = Record<PoseJudgment, number>;

export interface TrackScoreSummary {
  overallScore: number;
  judgmentCounts: PoseJudgmentCounts;
}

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

const sortedScoringKeyPosesCache = new WeakMap<
  readonly VideoKeyPose[],
  boolean
>();

function areKeyPosesSorted(keyPoses: readonly VideoKeyPose[]): boolean {
  const cached = sortedScoringKeyPosesCache.get(keyPoses);
  if (cached !== undefined) return cached;

  let sorted = true;
  for (let i = 1; i < keyPoses.length; i++) {
    if (keyPoses[i].timestamp < keyPoses[i - 1].timestamp) {
      sorted = false;
      break;
    }
  }
  sortedScoringKeyPosesCache.set(keyPoses, sorted);
  return sorted;
}

/**
 * Returns `true` when `time` intersects at least one unfinalized, unskipped
 * Key Pose Evaluation Window (`[t - 100ms, t + 100ms]`).
 */
export function hasActiveEvaluationWindow(
  state: PlayStageScoringState,
  keyPoses: readonly VideoKeyPose[],
  time: number,
): boolean {
  const sorted = areKeyPosesSorted(keyPoses);
  for (let i = 0; i < keyPoses.length; i++) {
    const poseTimestamp = keyPoses[i].timestamp;
    if (sorted && poseTimestamp - EVALUATION_WINDOW_HALF_WIDTH_SEC > time) {
      break;
    }
    if (state.finalizedScores[i] !== undefined || state.skippedIndices[i]) {
      continue;
    }
    if (isInsideEvaluationWindow(poseTimestamp, time)) {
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
  keyPoses: readonly VideoKeyPose[],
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
    if (!isInsideEvaluationWindow(keyPoses[i].timestamp, detectedAtTime)) {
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
  keyPoses: readonly VideoKeyPose[],
  currentTime: number,
  pendingSampleTime: number | null = null,
): PlayStageScoringState {
  const keptPopups =
    state.activePopups.length === 0
      ? state.activePopups
      : state.activePopups.filter(
          (popup) =>
            currentTime >= popup.emittedAtTime &&
            currentTime - popup.emittedAtTime <
              POSE_JUDGMENT_POPUP_DURATION_SEC,
        );
  const popupsPruned = keptPopups.length !== state.activePopups.length;

  let nextFinalized: Record<number, number> | null = null;
  let nextActivePeaks: Record<number, number> | null = null;
  let newPopups: PoseJudgmentPopup[] | null = null;
  const sorted = areKeyPosesSorted(keyPoses);

  for (let i = 0; i < keyPoses.length; i++) {
    const poseTimestamp = keyPoses[i].timestamp;
    const windowEnd = poseTimestamp + EVALUATION_WINDOW_HALF_WIDTH_SEC;
    if (currentTime <= windowEnd) {
      if (sorted) break;
      continue;
    }
    if (state.finalizedScores[i] !== undefined || state.skippedIndices[i]) {
      continue;
    }
    if (
      pendingSampleTime !== null &&
      isInsideEvaluationWindow(poseTimestamp, pendingSampleTime)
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
  keyPoses: readonly VideoKeyPose[],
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
    if (keyPoses[i].timestamp <= endTime) {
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
  keyPoses: readonly VideoKeyPose[],
  targetTime: number,
): PlayStageScoringState {
  const nextFinalized: Record<number, number> = {};
  const nextSkipped: Record<number, boolean> = {};

  for (let i = 0; i < keyPoses.length; i++) {
    const t = keyPoses[i].timestamp;
    if (t >= targetTime) {
      continue;
    }
    if (state.finalizedScores[i] !== undefined) {
      nextFinalized[i] = state.finalizedScores[i];
    } else if (
      state.skippedIndices[i] ||
      t + EVALUATION_WINDOW_HALF_WIDTH_SEC <= targetTime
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

/**
 * Computes the Player's live running average Pose Score (`0–100`) across all
 * finalized Key Poses so far, or returns `null` before the first Evaluation Window closes.
 */
export function computeRunningAverageScore(
  state: PlayStageScoringState,
): number | null {
  const scores = Object.values(state.finalizedScores);
  if (scores.length === 0) {
    return null;
  }

  let sum = 0;
  for (const score of scores) {
    sum += score;
  }
  return clampPoseScore(sum / scores.length);
}

/**
 * Computes the overall Track score (`0–100`) and per-tier Pose Judgment counts
 * across all Key Poses in the Track, counting any unattempted Key Poses as `0` (`Miss!`).
 */
export function computeTrackScoreSummary(
  state: PlayStageScoringState,
  keyPoses: readonly VideoKeyPose[],
): TrackScoreSummary {
  const judgmentCounts: PoseJudgmentCounts = {
    "Perfect!": 0,
    "Nice!": 0,
    "Good!": 0,
    "Okay!": 0,
    "Miss!": 0,
  };

  const totalKeyPoses = keyPoses.length;
  if (totalKeyPoses === 0) {
    return {
      overallScore: 0,
      judgmentCounts,
    };
  }

  let sum = 0;
  for (let i = 0; i < totalKeyPoses; i++) {
    const score = clampPoseScore(state.finalizedScores[i] ?? 0);
    sum += score;
    judgmentCounts[scoreToPoseJudgment(score)] += 1;
  }

  return {
    overallScore: clampPoseScore(sum / totalKeyPoses),
    judgmentCounts,
  };
}
