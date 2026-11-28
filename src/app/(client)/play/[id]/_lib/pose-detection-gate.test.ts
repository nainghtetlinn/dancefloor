import assert from "node:assert/strict";
import test from "node:test";
import type { KeyPose } from "@/app/admin/_lib/useRecordingStore";
import type { Keypoints } from "@/stores/useMoveNetStore";
import {
  createInitialScoringState,
  finalizeRemainingOnComplete,
  recordPoseDetectionFrame,
} from "./play-stage-scoring";
import { createPoseDetectionGate } from "./pose-detection-gate";

function makePose(mirror = false): Keypoints {
  const base: Keypoints = [
    [0.18, 0.5, 1],
    [0.16, 0.48, 1],
    [0.16, 0.52, 1],
    [0.18, 0.46, 1],
    [0.18, 0.54, 1],
    [0.28, 0.42, 1],
    [0.28, 0.58, 1],
    [0.18, 0.34, 1],
    [0.18, 0.66, 1],
    [0.08, 0.28, 1],
    [0.08, 0.72, 1],
    [0.52, 0.44, 1],
    [0.52, 0.56, 1],
    [0.7, 0.43, 1],
    [0.7, 0.57, 1],
    [0.88, 0.42, 1],
    [0.88, 0.58, 1],
  ];
  return mirror ? base.map(([y, x, s]) => [y, 1 - x, s]) : base;
}

test("Pausing or completing the Track immediately halts in-flight MoveNet detection without emitting stale Pose Judgments", async () => {
  const keyPoses: KeyPose[] = [
    { frameIndex: 1, audioTimestamp: 2.0, keypoints: makePose(false) },
  ];
  let state = createInitialScoringState();
  const gate = createPoseDetectionGate();

  let resolveInFlight!: (keypoints: Keypoints | null) => void;
  const started = gate.trigger({
    sampleTime: 2.0,
    videoTime: 10.0,
    detect: () =>
      new Promise<Keypoints | null>((resolve) => {
        resolveInFlight = resolve;
      }),
    onResult: (keypoints) => {
      state = recordPoseDetectionFrame(state, keyPoses, 2.0, keypoints, {
        mirrorCamera: true,
      });
    },
  });

  assert.equal(started, true);
  assert.equal(gate.getPendingSampleTime(), 2.0);

  // Duplicate video frame or concurrent trigger is blocked while in-flight
  assert.equal(
    gate.trigger({
      sampleTime: 2.02,
      videoTime: 10.1,
      detect: async () => null,
      onResult: () => {},
    }),
    false,
  );

  // Simulate Pause / Track completion halting detection while detect() is still in flight
  gate.halt();
  assert.equal(gate.getPendingSampleTime(), null);

  // Even when the in-flight MoveNet promise resolves later with a perfect pose, no stale score or judgment is recorded
  resolveInFlight(makePose(true));
  await new Promise((resolve) => setTimeout(resolve, 0));

  assert.equal(state.activePeaks[0], undefined);
  assert.equal(state.finalizedScores[0], undefined);
  assert.deepEqual(state.activePopups, []);

  // Finalizing on Track completion emits no delayed pop-up for the halted detection
  const completedState = finalizeRemainingOnComplete(state, keyPoses, 2.05);
  assert.equal(completedState.finalizedScores[0], 0);
  assert.deepEqual(completedState.activePopups, []);

  // Resuming at the same video frame after halt can trigger a fresh detection
  let resumedCount = 0;
  const resumed = gate.trigger({
    sampleTime: 2.02,
    videoTime: 10.0,
    detect: async () => makePose(true),
    onResult: () => {
      resumedCount += 1;
    },
  });
  assert.equal(resumed, true);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(resumedCount, 1);
});
