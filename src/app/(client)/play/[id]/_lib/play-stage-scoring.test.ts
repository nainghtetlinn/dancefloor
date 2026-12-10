import assert from "node:assert/strict";
import test from "node:test";
import type { KeyPose, VideoKeyPose } from "@/lib/choreography";
import { mirrorKeypoints } from "@/lib/skeleton-topology";
import type { Keypoints } from "@/stores/useMoveNetStore";
import {
  advanceScoringPlayback,
  computeRunningAverageScore,
  computeTrackScoreSummary,
  createInitialScoringState,
  finalizeRemainingOnComplete,
  hasActiveEvaluationWindow,
  isInsideEvaluationWindow,
  POSE_JUDGMENT_POPUP_DURATION_SEC,
  POSE_JUDGMENT_TIERS,
  recordPoseDetectionFrame,
  scrubScoringState,
} from "./play-stage-scoring";

function makePose(armOffsetY = 0, mirror = false): Keypoints {
  const base: Keypoints = [
    [0.18, 0.5, 1],
    [0.16, 0.48, 1],
    [0.16, 0.52, 1],
    [0.18, 0.46, 1],
    [0.18, 0.54, 1],
    [0.28, 0.42, 1],
    [0.28, 0.58, 1],
    [0.18 + armOffsetY, 0.34, 1],
    [0.18 + armOffsetY, 0.66, 1],
    [0.08 + armOffsetY, 0.28, 1],
    [0.08 + armOffsetY, 0.72, 1],
    [0.52, 0.44, 1],
    [0.52, 0.56, 1],
    [0.7, 0.43, 1],
    [0.7, 0.57, 1],
    [0.88, 0.42, 1],
    [0.88, 0.58, 1],
  ];
  return mirror ? mirrorKeypoints(base) : base;
}

test("Evaluation Window [t - 100ms, t + 100ms] gates MoveNet activation, retains peak Pose Score, and emits pop-up past t + 100ms", () => {
  const targetPose = makePose(0, false);
  const keyPoses: KeyPose[] = [
    { frameIndex: 10, audioTimestamp: 2.0, keypoints: targetPose },
  ];

  let state = createInitialScoringState();

  // Outside [1.9, 2.1] before window opens
  assert.equal(isInsideEvaluationWindow(2.0, 1.899), false);
  assert.equal(hasActiveEvaluationWindow(state, keyPoses, 1.899), false);

  // Inclusive window boundaries [1.9, 2.1]
  assert.equal(isInsideEvaluationWindow(2.0, 1.9), true);
  assert.equal(hasActiveEvaluationWindow(state, keyPoses, 1.9), true);
  assert.equal(isInsideEvaluationWindow(2.0, 2.1), true);
  assert.equal(hasActiveEvaluationWindow(state, keyPoses, 2.1), true);

  // Advance into window at 1.92s
  state = advanceScoringPlayback(state, keyPoses, 1.92);
  assert.equal(state.activePopups.length, 0);

  // First detected frame is slightly off (arms lower), second frame is exact (peak 100), third is slightly off again
  const imperfectPlayer = makePose(0.28, true);
  const exactPlayer = makePose(0, true);

  state = recordPoseDetectionFrame(state, keyPoses, 1.93, imperfectPlayer, {
    mirrorCamera: true,
  });
  const firstPeak = state.activePeaks[0];
  assert.ok(firstPeak > 0 && firstPeak < 100);

  state = recordPoseDetectionFrame(state, keyPoses, 2.0, exactPlayer, {
    mirrorCamera: true,
  });
  assert.equal(state.activePeaks[0], 100);

  state = recordPoseDetectionFrame(state, keyPoses, 2.08, imperfectPlayer, {
    mirrorCamera: true,
  });
  // Peak score retained (still 100, not overwritten by lower later frame)
  assert.equal(state.activePeaks[0], 100);

  // At t + 100ms exact (2.1), window has not closed yet
  state = advanceScoringPlayback(state, keyPoses, 2.1);
  assert.equal(state.finalizedScores[0], undefined);
  assert.equal(state.activePopups.length, 0);

  // Past t + 100ms (2.11), window closes, finalizes peak 100, and emits centered Perfect! pop-up
  state = advanceScoringPlayback(state, keyPoses, 2.11);
  assert.equal(state.finalizedScores[0], 100);
  assert.equal(hasActiveEvaluationWindow(state, keyPoses, 2.11), false);
  assert.equal(state.activePopups.length, 1);
  assert.deepEqual(state.activePopups[0], {
    keyPoseIndex: 0,
    score: 100,
    judgment: "Perfect!",
    emittedAtTime: 2.11,
  });
});

test("Evaluation Window defaults to 0 (Miss!) when no valid pose is detected before closing", () => {
  const keyPoses: KeyPose[] = [
    { frameIndex: 10, audioTimestamp: 1.5, keypoints: makePose(0, false) },
  ];

  let state = createInitialScoringState();
  state = advanceScoringPlayback(state, keyPoses, 1.45);
  state = recordPoseDetectionFrame(state, keyPoses, 1.5, null, {
    mirrorCamera: true,
  });

  state = advanceScoringPlayback(state, keyPoses, 1.61);
  assert.equal(state.finalizedScores[0], 0);
  assert.equal(state.activePopups.length, 1);
  assert.equal(state.activePopups[0].score, 0);
  assert.equal(state.activePopups[0].judgment, "Miss!");
});

test("Overlapping Evaluation Windows evaluate each active Key Pose concurrently with independent peaks", () => {
  const armsUpTarget = makePose(0, false);
  const armsLowerTarget = makePose(0.32, false);

  // Key Pose 0 at 3.00s ([2.90, 3.10]) and Key Pose 1 at 3.12s ([3.02, 3.22]) overlap on [3.02, 3.10]
  const keyPoses: KeyPose[] = [
    { frameIndex: 10, audioTimestamp: 3.0, keypoints: armsUpTarget },
    { frameIndex: 14, audioTimestamp: 3.12, keypoints: armsLowerTarget },
  ];

  let state = createInitialScoringState();
  state = advanceScoringPlayback(state, keyPoses, 3.05);
  assert.equal(hasActiveEvaluationWindow(state, keyPoses, 3.05), true);

  // Frame 1 at 3.05s matches Pose 0 cleanly (100) while scoring lower on Pose 1
  state = recordPoseDetectionFrame(state, keyPoses, 3.05, makePose(0, true), {
    mirrorCamera: true,
  });
  assert.equal(state.activePeaks[0], 100);
  assert.ok(state.activePeaks[1] !== undefined && state.activePeaks[1] < 95);

  // Frame 2 at 3.08s matches Pose 1 cleanly (100) without reducing Pose 0's peak (still 100)
  state = recordPoseDetectionFrame(
    state,
    keyPoses,
    3.08,
    makePose(0.32, true),
    { mirrorCamera: true },
  );
  assert.equal(state.activePeaks[0], 100);
  assert.equal(state.activePeaks[1], 100);

  // At 3.11s, Pose 0 closes (finalized 100 + popup), while Pose 1 stays open
  state = advanceScoringPlayback(state, keyPoses, 3.11);
  assert.equal(state.finalizedScores[0], 100);
  assert.equal(state.finalizedScores[1], undefined);
  assert.equal(hasActiveEvaluationWindow(state, keyPoses, 3.11), true);
  assert.equal(state.activePopups.length, 1);
  assert.equal(state.activePopups[0].keyPoseIndex, 0);

  // At 3.23s, Pose 1 closes (finalized 100 + second popup)
  state = advanceScoringPlayback(state, keyPoses, 3.23);
  assert.equal(state.finalizedScores[1], 100);
  assert.equal(hasActiveEvaluationWindow(state, keyPoses, 3.23), false);
  assert.equal(state.activePopups.length, 2);
  assert.equal(state.activePopups[1].keyPoseIndex, 1);
});

test("Active Pose Judgment pop-up emits on window close and prunes after duration", () => {
  const keyPoses: KeyPose[] = [
    { frameIndex: 1, audioTimestamp: 1.0, keypoints: makePose(0, false) },
  ];

  let state = createInitialScoringState();
  state = advanceScoringPlayback(state, keyPoses, 1.11);
  assert.equal(state.activePopups.length, 1);
  assert.equal(state.activePopups[0].judgment, "Miss!");

  // Still active just before duration expires
  state = advanceScoringPlayback(
    state,
    keyPoses,
    1.11 + POSE_JUDGMENT_POPUP_DURATION_SEC - 0.01,
  );
  assert.equal(state.activePopups.length, 1);

  // Advancing playback past popup duration prunes it from activePopups
  state = advanceScoringPlayback(
    state,
    keyPoses,
    1.11 + POSE_JUDGMENT_POPUP_DURATION_SEC + 0.01,
  );
  assert.equal(state.activePopups.length, 0);
});

test("scrubScoringState and finalizeRemainingOnComplete keep scoring synchronized", () => {
  const keyPoses: KeyPose[] = [
    { frameIndex: 1, audioTimestamp: 1.0, keypoints: makePose(0, false) },
    { frameIndex: 2, audioTimestamp: 3.0, keypoints: makePose(0, false) },
    { frameIndex: 3, audioTimestamp: 5.0, keypoints: makePose(0, false) },
  ];

  let state = createInitialScoringState();
  state = advanceScoringPlayback(state, keyPoses, 1.12);
  assert.equal(state.finalizedScores[0], 0);

  // Forward scrub to 4.0s clears active popups and skips Key Pose 1 (at 3.0s)
  state = scrubScoringState(state, keyPoses, 4.0);
  assert.equal(state.activePopups.length, 0);
  state = advanceScoringPlayback(state, keyPoses, 4.1);
  assert.equal(state.finalizedScores[1], undefined);
  assert.equal(state.activePopups.length, 0);

  // Backward scrub to 2.5s allows Key Pose 1 to be scored again
  state = scrubScoringState(state, keyPoses, 2.5);
  assert.equal(hasActiveEvaluationWindow(state, keyPoses, 3.0), true);
  state = recordPoseDetectionFrame(state, keyPoses, 3.0, makePose(0, true), {
    mirrorCamera: true,
  });
  state = advanceScoringPlayback(state, keyPoses, 3.12);
  assert.equal(state.finalizedScores[1], 100);

  // Finalizing at end of Track (5.0s) closes an active final window
  state = advanceScoringPlayback(state, keyPoses, 5.0);
  state = recordPoseDetectionFrame(state, keyPoses, 5.0, makePose(0, true), {
    mirrorCamera: true,
  });
  state = finalizeRemainingOnComplete(state, keyPoses, 5.0);
  assert.equal(state.finalizedScores[2], 100);
});

test("Backward scrub to T clears finalized scores at or after T, clears active peaks and pop-ups, and allows re-scoring", () => {
  const keyPoses: KeyPose[] = [
    { frameIndex: 1, audioTimestamp: 1.0, keypoints: makePose(0, false) },
    { frameIndex: 2, audioTimestamp: 2.0, keypoints: makePose(0, false) },
    { frameIndex: 3, audioTimestamp: 3.0, keypoints: makePose(0, false) },
  ];

  let state = createInitialScoringState();
  // Finalize Key Pose 0 (100) and Key Pose 1 (0), plus build active peak on Key Pose 2
  state = advanceScoringPlayback(state, keyPoses, 0.95);
  state = recordPoseDetectionFrame(state, keyPoses, 1.0, makePose(0, true), {
    mirrorCamera: true,
  });
  state = advanceScoringPlayback(state, keyPoses, 1.12);
  state = advanceScoringPlayback(state, keyPoses, 2.12);
  assert.equal(state.finalizedScores[0], 100);
  assert.equal(state.finalizedScores[1], 0);
  assert.equal(state.activePopups.length, 1);
  assert.equal(computeRunningAverageScore(state), 50);

  state = recordPoseDetectionFrame(state, keyPoses, 2.95, makePose(0, true), {
    mirrorCamera: true,
  });
  assert.equal(state.activePeaks[2], 100);

  // Scrub backward to exact timestamp T = 2.0: keeps Pose 0 (< 2.0), clears Pose 1 (>= 2.0), active peaks, and pop-ups
  state = scrubScoringState(state, keyPoses, 2.0);
  assert.equal(state.finalizedScores[0], 100);
  assert.equal(state.finalizedScores[1], undefined);
  assert.deepEqual(state.activePeaks, {});
  assert.deepEqual(state.activePopups, []);
  assert.equal(computeRunningAverageScore(state), 100);

  // Re-playing through Pose 1 (2.0s) and Pose 2 (3.0s) scores them cleanly again
  assert.equal(hasActiveEvaluationWindow(state, keyPoses, 2.0), true);
  state = recordPoseDetectionFrame(state, keyPoses, 2.0, makePose(0, true), {
    mirrorCamera: true,
  });
  state = advanceScoringPlayback(state, keyPoses, 2.11);
  assert.equal(state.finalizedScores[1], 100);
  assert.equal(state.activePopups[0]?.judgment, "Perfect!");
  assert.equal(computeRunningAverageScore(state), 100);
});

test("Forward scrub to T skips passed Key Poses (including at exact window end) without delayed detections or pop-ups", () => {
  const keyPoses: KeyPose[] = [
    { frameIndex: 1, audioTimestamp: 1.0, keypoints: makePose(0, false) },
    { frameIndex: 2, audioTimestamp: 2.0, keypoints: makePose(0, false) },
    { frameIndex: 3, audioTimestamp: 4.0, keypoints: makePose(0, false) },
  ];

  let state = createInitialScoringState();
  // Emit a popup for Key Pose 0 at 1.11s
  state = advanceScoringPlayback(state, keyPoses, 1.11);
  assert.equal(state.activePopups.length, 1);

  // Forward scrub to exact end of Key Pose 1's Evaluation Window (2.0 + 0.1 = 2.1s)
  state = scrubScoringState(state, keyPoses, 2.1);
  assert.deepEqual(state.activePopups, []);
  assert.equal(hasActiveEvaluationWindow(state, keyPoses, 2.1), false);

  // Even if a frame arrives at 2.1s or playback advances to 2.2s, Key Pose 1 must not score or emit a Miss! pop-up
  state = recordPoseDetectionFrame(state, keyPoses, 2.1, makePose(0, true), {
    mirrorCamera: true,
  });
  assert.equal(state.activePeaks[1], undefined);

  state = advanceScoringPlayback(state, keyPoses, 2.2);
  assert.equal(state.finalizedScores[1], undefined);
  assert.deepEqual(state.activePopups, []);

  // Key Pose 2 at 4.0s remains unskipped and scores normally
  assert.equal(hasActiveEvaluationWindow(state, keyPoses, 4.0), true);
  state = recordPoseDetectionFrame(state, keyPoses, 4.0, makePose(0, true), {
    mirrorCamera: true,
  });
  state = advanceScoringPlayback(state, keyPoses, 4.11);
  assert.equal(state.finalizedScores[2], 100);
  assert.equal(state.activePopups[0]?.keyPoseIndex, 2);
});

test("advanceScoringPlayback defers closing a window while an in-flight detection from inside it is pending", () => {
  const keyPoses: KeyPose[] = [
    { frameIndex: 1, audioTimestamp: 2.0, keypoints: makePose(0, false) },
  ];

  let state = createInitialScoringState();
  // Frame captured at 2.08s (inside [1.9, 2.1]) is still in-flight at 2.11s
  state = advanceScoringPlayback(state, keyPoses, 2.11, 2.08);
  assert.equal(state.finalizedScores[0], undefined);
  assert.equal(state.activePopups.length, 0);

  // In-flight detection resolves with sampleTime 2.08, then next tick has no pending sample
  state = recordPoseDetectionFrame(state, keyPoses, 2.08, makePose(0, true), {
    mirrorCamera: true,
  });
  state = advanceScoringPlayback(state, keyPoses, 2.12, null);
  assert.equal(state.finalizedScores[0], 100);
  assert.equal(state.activePopups.length, 1);
  assert.equal(state.activePopups[0].judgment, "Perfect!");
});

test("computeRunningAverageScore returns null before first Evaluation Window closes and updates with rounded average after each Key Pose finalizes", () => {
  const keyPoses: KeyPose[] = [
    { frameIndex: 1, audioTimestamp: 1.0, keypoints: makePose(0, false) },
    { frameIndex: 2, audioTimestamp: 2.0, keypoints: makePose(0, false) },
    { frameIndex: 3, audioTimestamp: 3.0, keypoints: makePose(0, false) },
  ];

  let state = createInitialScoringState();
  assert.equal(computeRunningAverageScore(state), null);

  // Inside first window before closing: active peak exists, still null for HUD running average
  state = recordPoseDetectionFrame(state, keyPoses, 1.0, makePose(0, true), {
    mirrorCamera: true,
  });
  assert.equal(computeRunningAverageScore(state), null);

  // First Key Pose finalizes at 100
  state = advanceScoringPlayback(state, keyPoses, 1.11);
  assert.equal(computeRunningAverageScore(state), 100);

  // Second Key Pose misses at 0 -> average (100 + 0) / 2 = 50
  state = advanceScoringPlayback(state, keyPoses, 2.11);
  assert.equal(computeRunningAverageScore(state), 50);

  // Third Key Pose scores a non-integer average that rounds cleanly
  state = {
    ...state,
    finalizedScores: {
      0: 91,
      1: 82,
      2: 75,
    },
  };
  // (91 + 82 + 75) / 3 = 248 / 3 = 82.666... -> 83
  assert.equal(computeRunningAverageScore(state), 83);

  // Scrubbing back before first Key Pose clears running average back to null
  state = scrubScoringState(state, keyPoses, 0.5);
  assert.equal(computeRunningAverageScore(state), null);
});

test("computeTrackScoreSummary computes overall Track average and Pose Judgment tier counts across all Key Poses including missed/unattempted ones", () => {
  const keyPoses: KeyPose[] = [
    { frameIndex: 1, audioTimestamp: 1.0, keypoints: makePose(0, false) }, // 90 -> Perfect!
    { frameIndex: 2, audioTimestamp: 2.0, keypoints: makePose(0, false) }, // skipped/unattempted -> 0 (Miss!)
    { frameIndex: 3, audioTimestamp: 3.0, keypoints: makePose(0, false) }, // 80 -> Nice!
    { frameIndex: 4, audioTimestamp: 4.0, keypoints: makePose(0, false) }, // 70 -> Good!
    { frameIndex: 5, audioTimestamp: 5.0, keypoints: makePose(0, false) }, // 50 -> Okay!
    { frameIndex: 6, audioTimestamp: 6.0, keypoints: makePose(0, false) }, // 20 -> Miss!
  ];

  const state = {
    ...createInitialScoringState(),
    finalizedScores: {
      0: 90,
      2: 80,
      3: 70,
      4: 50,
      5: 20,
    },
    skippedIndices: {
      1: true,
    },
  };

  // Sum = 90 + 0 + 80 + 70 + 50 + 20 = 310; 310 / 6 = 51.666... -> 52
  const summary = computeTrackScoreSummary(state, keyPoses);
  assert.deepEqual(POSE_JUDGMENT_TIERS, [
    "Perfect!",
    "Nice!",
    "Good!",
    "Okay!",
    "Miss!",
  ]);
  assert.deepEqual(summary, {
    overallScore: 52,
    judgmentCounts: {
      "Perfect!": 1,
      "Nice!": 1,
      "Good!": 1,
      "Okay!": 1,
      "Miss!": 2,
    },
  });
});

test("computeTrackScoreSummary returns 0 overall score and zeroed tier counts when a Track has no Key Poses", () => {
  const summary = computeTrackScoreSummary(createInitialScoringState(), []);
  assert.deepEqual(summary, {
    overallScore: 0,
    judgmentCounts: {
      "Perfect!": 0,
      "Nice!": 0,
      "Good!": 0,
      "Okay!": 0,
      "Miss!": 0,
    },
  });
});

test("Restart or Replay scoring reset clears finalized scores, active peaks, skipped indices, and pop-ups", () => {
  const keyPoses: KeyPose[] = [
    { frameIndex: 1, audioTimestamp: 1.0, keypoints: makePose(0, false) },
    { frameIndex: 2, audioTimestamp: 2.0, keypoints: makePose(0, false) },
  ];

  // Build non-empty finalized score, popup, skipped index, and active window peak
  let scoring = createInitialScoringState();
  scoring = scrubScoringState(scoring, keyPoses, 1.5); // skips Pose 0
  scoring = recordPoseDetectionFrame(
    scoring,
    keyPoses,
    2.0,
    makePose(0, true),
    {
      mirrorCamera: true,
    },
  );
  scoring = {
    ...scoring,
    finalizedScores: { 0: 88 },
    activePopups: [
      {
        keyPoseIndex: 0,
        score: 88,
        judgment: "Perfect!",
        emittedAtTime: 1.11,
      },
    ],
  };

  assert.equal(computeRunningAverageScore(scoring), 88);
  assert.equal(scoring.activePeaks[1], 100);
  assert.equal(scoring.skippedIndices[0], true);

  const reset = createInitialScoringState();
  assert.deepEqual(reset.finalizedScores, {});
  assert.deepEqual(reset.activePeaks, {});
  assert.deepEqual(reset.skippedIndices, {});
  assert.deepEqual(reset.activePopups, []);
  assert.equal(computeRunningAverageScore(reset), null);
});

test("Evaluation Window scoring and Player-only mirrorCamera comparison work with v2 VideoKeyPose arrays", () => {
  const targetPose = makePose(0, false);
  const v2KeyPoses: VideoKeyPose[] = [
    { timestamp: 2.0, keypoints: targetPose },
    { timestamp: 4.0, keypoints: makePose(0.25, false) },
  ];

  let state = createInitialScoringState();
  assert.equal(hasActiveEvaluationWindow(state, v2KeyPoses, 1.95), true);

  // Player mirrors camera; target stays unmirrored
  state = recordPoseDetectionFrame(state, v2KeyPoses, 2.0, makePose(0, true), {
    mirrorCamera: true,
  });
  state = advanceScoringPlayback(state, v2KeyPoses, 2.15);
  assert.equal(state.finalizedScores[0], 100);
  assert.equal(state.activePopups[0]?.judgment, "Perfect!");

  state = scrubScoringState(state, v2KeyPoses, 3.5);
  assert.equal(state.finalizedScores[0], 100);
  assert.equal(state.finalizedScores[1], undefined);

  state = finalizeRemainingOnComplete(state, v2KeyPoses, 4.0);
  const summary = computeTrackScoreSummary(state, v2KeyPoses);
  assert.equal(summary.overallScore, 50);
  assert.equal(summary.judgmentCounts["Perfect!"], 1);
  assert.equal(summary.judgmentCounts["Miss!"], 1);
});
