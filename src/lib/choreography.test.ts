import assert from "node:assert/strict";
import test from "node:test";
import type { Keypoints } from "@/stores/useMoveNetStore";
import {
  CHOREOGRAPHY_V2_VERSION,
  getActiveKeyPoseCues,
  parseChoreographyExportV2,
  prepareChoreographyExportV2,
  resolvePlaybackTick,
  type VideoKeyPose,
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

test("getActiveKeyPoseCues slides in during lead-in window and disappears at timestamp", () => {
  const keyPoses: VideoKeyPose[] = [
    { timestamp: 5.0, keypoints: makeKeypoints() },
    { timestamp: 8.0, keypoints: makeKeypoints() },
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
  const keyPoses: VideoKeyPose[] = [
    { timestamp: 5.0, keypoints: makeKeypoints() },
  ];

  const atHit = getActiveKeyPoseCues(keyPoses, 5.0, 2.5, 0.4);
  assert.equal(atHit.length, 1);
  assert.equal(atHit[0].progress, 1);
  assert.equal(atHit[0].exitProgress, 0);

  const midExit = getActiveKeyPoseCues(keyPoses, 5.2, 2.5, 0.4);
  assert.equal(midExit.length, 1);
  assert.equal(midExit[0].progress, 1);
  assert.ok(Math.abs(midExit[0].exitProgress - 0.5) < 1e-6);

  assert.equal(getActiveKeyPoseCues(keyPoses, 5.4, 2.5, 0.4).length, 0);
});

test("getActiveKeyPoseCues handles sorted multi-pose binary search and unsorted arrays accurately", () => {
  const sortedPoses: VideoKeyPose[] = [
    { timestamp: 1.0, keypoints: makeKeypoints() },
    { timestamp: 3.0, keypoints: makeKeypoints() },
    { timestamp: 5.0, keypoints: makeKeypoints() },
    { timestamp: 5.0, keypoints: makeKeypoints() },
    { timestamp: 10.0, keypoints: makeKeypoints() },
  ];

  const cues = getActiveKeyPoseCues(sortedPoses, 4.8, 2.5, 0.35);
  assert.deepEqual(
    cues.map((c) => c.index),
    [2, 3],
  );
  assert.equal(getActiveKeyPoseCues(sortedPoses, 20.0, 2.5, 0.35).length, 0);

  const unsortedPoses: VideoKeyPose[] = [
    { timestamp: 8.0, keypoints: makeKeypoints() },
    { timestamp: 2.0, keypoints: makeKeypoints() },
  ];
  assert.deepEqual(
    getActiveKeyPoseCues(unsortedPoses, 1.0, 2.5, 0.35).map((c) => c.index),
    [1],
  );
});

test("prepareChoreographyExportV2 sorts keyPoses by timestamp, binarizes scores, omits frames, and never mirrors", () => {
  const keyPoses: VideoKeyPose[] = [
    {
      timestamp: 4.5,
      keypoints: makeKeypoints({
        0: [0.25, 0.2, 0.3],
        9: [0.1, 0.3, 0.95], // Left Wrist (kept at index 9, x=0.3)
        10: [0.7, 0.65, 0.25], // Right Wrist (below threshold -> score 0)
      }),
    },
    {
      timestamp: 1.25,
      keypoints: makeKeypoints({
        0: [-0.2, 1.4, 0.8],
      }),
    },
  ];

  const exported = prepareChoreographyExportV2(keyPoses, { threshold: 0.3 });

  assert.equal(exported.version, CHOREOGRAPHY_V2_VERSION);
  assert.deepEqual(Object.keys(exported), ["version", "keyPoses"]);
  assert.equal(exported.keyPoses.length, 2);

  assert.equal(exported.keyPoses[0].timestamp, 1.25);
  assert.deepEqual(Object.keys(exported.keyPoses[0]), [
    "timestamp",
    "keypoints",
  ]);
  assert.deepEqual(exported.keyPoses[0].keypoints[0], [0, 1, 1]);

  assert.equal(exported.keyPoses[1].timestamp, 4.5);
  assert.deepEqual(exported.keyPoses[1].keypoints[0], [0.25, 0.2, 1]);
  assert.deepEqual(exported.keyPoses[1].keypoints[9], [0.1, 0.3, 1]);
  assert.deepEqual(exported.keyPoses[1].keypoints[10], [0.7, 0.65, 0]);
});

test("parseChoreographyExportV2 accepts valid v2 keyPoses-only payloads and rejects v1 or malformed payloads", () => {
  const validPayload = {
    version: 2,
    keyPoses: [
      {
        timestamp: 0.5,
        keypoints: makeKeypoints({ 0: [0.3, 0.5, 1] }),
      },
      {
        timestamp: 2.0,
        keypoints: makeKeypoints({ 9: [0.2, 0.4, 1] }),
      },
    ],
  };

  const parsed = parseChoreographyExportV2(validPayload);
  assert.equal(parsed.version, 2);
  assert.equal(parsed.keyPoses.length, 2);
  assert.equal(parsed.keyPoses[0].timestamp, 0.5);
  assert.deepEqual(parsed.keyPoses[0].keypoints[0], [0.3, 0.5, 1]);

  const invalidPayloads: unknown[] = [
    null,
    "not-an-object",
    {
      version: 1,
      frames: [{ audioTimestamp: 0, keypoints: makeKeypoints() }],
      keyPoses: [
        { frameIndex: 0, audioTimestamp: 0, keypoints: makeKeypoints() },
      ],
    },
    { version: 2, frames: [], keyPoses: [] },
    { version: 2, keyPoses: "bad" },
    {
      version: 2,
      keyPoses: [{ timestamp: -0.1, keypoints: makeKeypoints() }],
    },
    {
      version: 2,
      keyPoses: [{ timestamp: Number.NaN, keypoints: makeKeypoints() }],
    },
    {
      version: 2,
      keyPoses: [{ audioTimestamp: 1.0, keypoints: makeKeypoints() }],
    },
    {
      version: 2,
      keyPoses: [{ timestamp: 1.0, keypoints: [[0.5, 0.5, 1]] }],
    },
  ];

  for (const payload of invalidPayloads) {
    assert.throws(() => parseChoreographyExportV2(payload), Error);
  }
});

test("resolvePlaybackTick stops and clamps when reaching Track end time", () => {
  assert.deepEqual(resolvePlaybackTick(10.5, 24.85), {
    finished: false,
    time: 10.5,
  });

  assert.deepEqual(resolvePlaybackTick(24.85, 24.85), {
    finished: true,
    time: 24.85,
  });
  assert.deepEqual(resolvePlaybackTick(25.12, 24.85), {
    finished: true,
    time: 24.85,
  });

  assert.deepEqual(resolvePlaybackTick(0.016, 0), {
    finished: true,
    time: 0,
  });

  assert.deepEqual(resolvePlaybackTick(42.0, null), {
    finished: false,
    time: 42.0,
  });
});
