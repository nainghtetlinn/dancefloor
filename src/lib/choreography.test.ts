import assert from "node:assert/strict";
import test from "node:test";
import type { KeyPose, RecordedFrame } from "@/app/admin/lib/useRecordingStore";
import type { Keypoints } from "@/stores/useMoveNetStore";
import {
  CHOREOGRAPHY_VERSION,
  getActiveKeyPoseCues,
  interpolateFrameAtTime,
  parseChoreographyExport,
  prepareChoreographyExport,
} from "./choreography";

function makeKeypoints(
  overrides: Record<number, [number, number, number]> = {},
): Keypoints {
  const kps: Keypoints = Array.from({ length: 17 }, () => [0.5, 0.5, 0.9]);
  for (const [idx, val] of Object.entries(overrides)) {
    kps[Number(idx)] = val;
  }
  return kps;
}

test("interpolateFrameAtTime handles empty frames and boundary clamping", () => {
  assert.equal(interpolateFrameAtTime([], 1.0, 0.3), null);

  const frames: RecordedFrame[] = [
    {
      audioTimestamp: 1.0,
      keypoints: makeKeypoints({ 0: [0.2, 0.4, 0.8], 1: [0.1, 0.2, 0.2] }),
    },
    {
      audioTimestamp: 2.0,
      keypoints: makeKeypoints({ 0: [0.6, 0.8, 0.9], 1: [0.3, 0.4, 0.9] }),
    },
  ];

  const before = interpolateFrameAtTime(frames, 0.5, 0.3)!;
  assert.deepEqual(before[0], [0.2, 0.4, 1]);
  assert.deepEqual(before[1], [0.1, 0.2, 0]);

  const after = interpolateFrameAtTime(frames, 3.0, 0.3)!;
  assert.deepEqual(after[0], [0.6, 0.8, 1]);
  assert.deepEqual(after[1], [0.3, 0.4, 1]);
});

test("interpolateFrameAtTime creates smooth virtual frames and hides occluded joints", () => {
  const frames: RecordedFrame[] = [
    {
      audioTimestamp: 1.0,
      keypoints: makeKeypoints({
        0: [0.2, 0.4, 0.85],
        9: [0.3, 0.1, 0.15], // below threshold in f0
      }),
    },
    {
      audioTimestamp: 2.0,
      keypoints: makeKeypoints({
        0: [0.6, 0.8, 0.95],
        9: [0.7, 0.9, 0.95], // visible in f1
      }),
    },
  ];

  const mid = interpolateFrameAtTime(frames, 1.25, 0.3)!;
  assert.ok(Math.abs(mid[0][0] - 0.3) < 1e-6);
  assert.ok(Math.abs(mid[0][1] - 0.5) < 1e-6);
  assert.equal(mid[0][2], 1);

  // Keypoint 9 was below threshold in f0, so virtual frame hides it (score 0)
  assert.equal(mid[9][2], 0);
});

test("getActiveKeyPoseCues slides in during lead-in window and disappears at timestamp", () => {
  const keyPoses: KeyPose[] = [
    { frameIndex: 10, audioTimestamp: 5.0, keypoints: makeKeypoints() },
    { frameIndex: 25, audioTimestamp: 8.0, keypoints: makeKeypoints() },
  ];

  // Before 2.5s lead-in
  assert.equal(getActiveKeyPoseCues(keyPoses, 2.0, 2.5).length, 0);

  // Midway through lead-in for P1 (2.5s before 5.0 -> at 3.75s progress = 0.5)
  const midCues = getActiveKeyPoseCues(keyPoses, 3.75, 2.5);
  assert.equal(midCues.length, 1);
  assert.equal(midCues[0].index, 0);
  assert.ok(Math.abs(midCues[0].progress - 0.5) < 1e-6);

  // Exactly at timestamp 5.0 -> P1 disappears; P2 is 3.0s away so not entered yet
  assert.equal(getActiveKeyPoseCues(keyPoses, 5.0, 2.5).length, 0);

  // At 6.0s -> P2 enters (2.0s remaining -> progress 0.2)
  const p2Cues = getActiveKeyPoseCues(keyPoses, 6.0, 2.5);
  assert.equal(p2Cues.length, 1);
  assert.equal(p2Cues[0].index, 1);
  assert.ok(Math.abs(p2Cues[0].progress - 0.2) < 1e-6);
});

test("getActiveKeyPoseCues retains cues during exitSec for scale-and-fade effect", () => {
  const keyPoses: KeyPose[] = [
    { frameIndex: 10, audioTimestamp: 5.0, keypoints: makeKeypoints() },
  ];

  // Exactly at timestamp with exitSec = 0.4 -> progress = 1, exitProgress = 0
  const atHit = getActiveKeyPoseCues(keyPoses, 5.0, 2.5, 0.4);
  assert.equal(atHit.length, 1);
  assert.equal(atHit[0].progress, 1);
  assert.equal(atHit[0].exitProgress, 0);

  // Midway through exit window -> exitProgress = 0.5
  const midExit = getActiveKeyPoseCues(keyPoses, 5.2, 2.5, 0.4);
  assert.equal(midExit.length, 1);
  assert.equal(midExit[0].progress, 1);
  assert.ok(Math.abs(midExit[0].exitProgress - 0.5) < 1e-6);

  // Past exit window -> removed
  assert.equal(getActiveKeyPoseCues(keyPoses, 5.4, 2.5, 0.4).length, 0);
});

test("prepareChoreographyExport binarizes scores to 0/1, bakes mirror, and syncs keyPoses", () => {
  const frames: RecordedFrame[] = [
    {
      audioTimestamp: 1.0,
      keypoints: makeKeypoints({ 0: [0.25, 0.2, 0.3], 1: [0.5, 0.8, 0.29] }),
    },
    {
      audioTimestamp: 2.0,
      keypoints: makeKeypoints({ 0: [0.4, 0.1, 0.95], 1: [0.6, 0.7, 0.05] }),
    },
  ];

  // Stale keyPose values on frameIndex 1 should be synced from edited frames
  const keyPoses: KeyPose[] = [
    {
      frameIndex: 1,
      audioTimestamp: 1.99,
      keypoints: makeKeypoints({ 0: [0.99, 0.99, 0.1] }),
    },
  ];

  const exported = prepareChoreographyExport(frames, keyPoses, {
    threshold: 0.3,
    mirrorCamera: true,
  });

  assert.equal(exported.version, CHOREOGRAPHY_VERSION);
  assert.equal(exported.frames.length, 2);
  assert.equal(exported.keyPoses.length, 1);

  // Frame 0: keypoint 0 score 0.3 >= 0.3 -> 1, x = 1 - 0.2 = 0.8
  assert.equal(exported.frames[0].keypoints[0][2], 1);
  assert.ok(Math.abs(exported.frames[0].keypoints[0][1] - 0.8) < 1e-6);

  // Frame 0: keypoint 1 score 0.29 < 0.3 -> 0
  assert.equal(exported.frames[0].keypoints[1][2], 0);

  // KeyPose synced from Frame 1 & mirrored
  assert.equal(exported.keyPoses[0].audioTimestamp, 2.0);
  assert.equal(exported.keyPoses[0].keypoints[0][2], 1);
  assert.ok(Math.abs(exported.keyPoses[0].keypoints[0][1] - 0.9) < 1e-6);
  assert.equal(exported.keyPoses[0].keypoints[1][2], 0);
});

test("parseChoreographyExport accepts valid v1 payloads", () => {
  const validPayload = {
    version: 1,
    frames: [
      { audioTimestamp: 0, keypoints: makeKeypoints({ 0: [0.2, 0.5, 1] }) },
      { audioTimestamp: 0.5, keypoints: makeKeypoints({ 0: [0.3, 0.5, 1] }) },
    ],
    keyPoses: [
      {
        frameIndex: 1,
        audioTimestamp: 0.5,
        keypoints: makeKeypoints({ 0: [0.3, 0.5, 1] }),
      },
    ],
  };

  const parsed = parseChoreographyExport(validPayload);
  assert.equal(parsed.version, 1);
  assert.equal(parsed.frames.length, 2);
  assert.equal(parsed.keyPoses.length, 1);
  assert.deepEqual(parsed.frames[0].keypoints[0], [0.2, 0.5, 1]);
});

test("parseChoreographyExport rejects malformed or unsupported payloads", () => {
  const invalidPayloads: unknown[] = [
    null,
    "not-an-object",
    {},
    { version: 2, frames: [], keyPoses: [] },
    { version: 1, frames: "bad", keyPoses: [] },
    { version: 1, frames: [], keyPoses: "bad" },
    {
      version: 1,
      frames: [{ audioTimestamp: -1, keypoints: makeKeypoints() }],
      keyPoses: [],
    },
    {
      version: 1,
      frames: [{ audioTimestamp: 0, keypoints: [[0.5, 0.5, 1]] }],
      keyPoses: [],
    },
    {
      version: 1,
      frames: [{ audioTimestamp: 0, keypoints: makeKeypoints() }],
      keyPoses: [
        { frameIndex: -1, audioTimestamp: 0, keypoints: makeKeypoints() },
      ],
    },
    {
      version: 1,
      frames: [
        {
          audioTimestamp: Number.NaN,
          keypoints: makeKeypoints(),
        },
      ],
      keyPoses: [],
    },
  ];

  for (const payload of invalidPayloads) {
    assert.throws(() => parseChoreographyExport(payload), Error);
  }
});
