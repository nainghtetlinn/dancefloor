import assert from "node:assert/strict";
import test from "node:test";
import { comparePoses } from "@/app/(client)/_lib/pose-comparison";
import { mirrorKeypoints } from "@/lib/skeleton-topology";
import type { Keypoints } from "@/stores/useMoveNetStore";
import {
  canonicalizeCapturedKeypoints,
  countValidKeypoints,
} from "./pose-test-utils";

const SAMPLE_RAW_POSE: Keypoints = [
  [0.18, 0.5, 0.95], // 0: Nose
  [0.16, 0.48, 0.9], // 1: Left Eye
  [0.16, 0.52, 0.9], // 2: Right Eye
  [0.18, 0.46, 0.85], // 3: Left Ear
  [0.18, 0.54, 0.85], // 4: Right Ear
  [0.28, 0.42, 0.95], // 5: Left Shoulder
  [0.28, 0.58, 0.95], // 6: Right Shoulder
  [0.16, 0.34, 0.9], // 7: Left Elbow (raised)
  [0.42, 0.62, 0.9], // 8: Right Elbow (down)
  [0.06, 0.3, 0.9], // 9: Left Wrist (raised)
  [0.56, 0.64, 0.9], // 10: Right Wrist (down)
  [0.52, 0.44, 0.95], // 11: Left Hip
  [0.52, 0.56, 0.95], // 12: Right Hip
  [0.7, 0.43, 0.9], // 13: Left Knee
  [0.7, 0.57, 0.9], // 14: Right Knee
  [0.88, 0.42, 0.9], // 15: Left Ankle
  [0.88, 0.58, 0.9], // 16: Right Ankle
];

test("canonicalizeCapturedKeypoints flips horizontal coordinate and swaps Left/Right indices when mirrored", () => {
  const unmirrored = canonicalizeCapturedKeypoints(SAMPLE_RAW_POSE, false);
  assert.deepEqual(unmirrored, SAMPLE_RAW_POSE);

  const mirrored = canonicalizeCapturedKeypoints(SAMPLE_RAW_POSE, true);
  // Raw Left Wrist (9) at x=0.30 raised -> mirrored Right Wrist (10) at x=0.70 raised
  assert.equal(mirrored[10][0], SAMPLE_RAW_POSE[9][0]);
  assert.ok(Math.abs(mirrored[10][1] - 0.7) < 1e-6);
  assert.equal(mirrored[10][2], SAMPLE_RAW_POSE[9][2]);

  // Raw Right Wrist (10) at x=0.64 lowered -> mirrored Left Wrist (9) at x=0.36 lowered
  assert.equal(mirrored[9][0], SAMPLE_RAW_POSE[10][0]);
  assert.ok(Math.abs(mirrored[9][1] - 0.36) < 1e-6);
  assert.equal(mirrored[9][2], SAMPLE_RAW_POSE[10][2]);

  // Same raw webcam pose captured with mirrorCamera=true scores 100 against itself when live mirrorCamera=true
  assert.equal(
    comparePoses(SAMPLE_RAW_POSE, mirrored, { mirrorCamera: true }),
    100,
  );
  // Same raw webcam pose captured with mirrorCamera=false scores 100 against itself when live mirrorCamera=false
  assert.equal(
    comparePoses(SAMPLE_RAW_POSE, unmirrored, { mirrorCamera: false }),
    100,
  );

  // Visually matching live pose with opposite mirrorCamera setting also scores 100
  // (e.g., captured mirrored with physical left-up, then live unmirrored with physical right-up matching the photo)
  const visuallyMatchingUnmirroredLive = mirrorKeypoints(SAMPLE_RAW_POSE);
  assert.equal(
    comparePoses(visuallyMatchingUnmirroredLive, mirrored, {
      mirrorCamera: false,
    }),
    100,
  );
  // Conversely, captured unmirrored then live mirrored with visually matching pose scores 100
  assert.equal(
    comparePoses(visuallyMatchingUnmirroredLive, unmirrored, {
      mirrorCamera: true,
    }),
    100,
  );

  // Visually opposite pose when mirror setting flips scores low (not a false match)
  assert.ok(
    comparePoses(SAMPLE_RAW_POSE, mirrored, { mirrorCamera: false }) < 70,
  );
  assert.ok(
    comparePoses(SAMPLE_RAW_POSE, unmirrored, { mirrorCamera: true }) < 70,
  );
});

test("countValidKeypoints counts keypoints meeting threshold with finite coordinates", () => {
  assert.equal(countValidKeypoints(null, 0.3), 0);

  const partial: Keypoints = [
    [0.2, 0.5, 0.8],
    [0.2, 0.5, 0.3],
    [0.2, 0.5, 0.29],
    [Number.NaN, 0.5, 0.9],
  ];
  assert.equal(countValidKeypoints(partial, 0.3), 2);
});
