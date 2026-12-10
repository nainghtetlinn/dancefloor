import assert from "node:assert/strict";
import test from "node:test";
import type { Keypoints } from "@/stores/useMoveNetStore";
import {
  CHOREOGRAPHY_V2_VERSION,
  CHOREOGRAPHY_VERSION,
  getActiveKeyPoseCues,
  getChoreographyEndTime,
  getKeyPoseTimestamp,
  interpolateFrameAtTime,
  type KeyPose,
  parseAnyChoreographyExport,
  parseChoreographyExport,
  parseChoreographyExportV2,
  prepareChoreographyExport,
  prepareChoreographyExportV2,
  type RecordedFrame,
  resolvePlaybackTick,
  resolvePublishTrackDuration,
  resolveTrackDuration,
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

test("getActiveKeyPoseCues and getKeyPoseTimestamp support v2 VideoKeyPose payloads", () => {
  const v2KeyPoses: VideoKeyPose[] = [
    { timestamp: 5.0, keypoints: makeKeypoints() },
    { timestamp: 8.0, keypoints: makeKeypoints() },
  ];

  assert.equal(getKeyPoseTimestamp(v2KeyPoses[0]), 5.0);
  const cues = getActiveKeyPoseCues(v2KeyPoses, 3.75, 2.5, 0.4);
  assert.equal(cues.length, 1);
  assert.equal(cues[0].index, 0);
  assert.ok(Math.abs(cues[0].progress - 0.5) < 1e-6);
});

test("prepareChoreographyExport binarizes scores to 0/1, bakes mirror with Left/Right swap, and syncs keyPoses", () => {
  const frames: RecordedFrame[] = [
    {
      audioTimestamp: 1.0,
      keypoints: makeKeypoints({
        0: [0.25, 0.2, 0.3],
        1: [0.5, 0.8, 0.29], // Left Eye (below threshold)
        2: [0.5, 0.35, 0.9], // Right Eye (valid)
        9: [0.1, 0.3, 0.95], // Left Wrist (raised on screen-left raw)
        10: [0.7, 0.65, 0.95], // Right Wrist (down on screen-right raw)
      }),
    },
    {
      audioTimestamp: 2.0,
      keypoints: makeKeypoints({
        0: [0.4, 0.1, 0.95],
        1: [0.6, 0.7, 0.05], // Left Eye (below threshold)
        2: [0.6, 0.3, 0.9], // Right Eye (valid)
      }),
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

  // Frame 0: Nose (0) stays at index 0, score 0.3 >= 0.3 -> 1, x = 1 - 0.2 = 0.8
  assert.equal(exported.frames[0].keypoints[0][2], 1);
  assert.ok(Math.abs(exported.frames[0].keypoints[0][1] - 0.8) < 1e-6);

  // Frame 0: Left Eye (1) and Right Eye (2) swap while mirroring x
  assert.equal(exported.frames[0].keypoints[2][2], 0);
  assert.ok(Math.abs(exported.frames[0].keypoints[2][1] - 0.2) < 1e-6);
  assert.equal(exported.frames[0].keypoints[1][2], 1);
  assert.ok(Math.abs(exported.frames[0].keypoints[1][1] - 0.65) < 1e-6);

  // Frame 0: Left Wrist (9) and Right Wrist (10) swap so raised arm moves to index 10 at x = 0.7
  assert.equal(exported.frames[0].keypoints[10][0], 0.1);
  assert.ok(Math.abs(exported.frames[0].keypoints[10][1] - 0.7) < 1e-6);
  assert.equal(exported.frames[0].keypoints[9][0], 0.7);
  assert.ok(Math.abs(exported.frames[0].keypoints[9][1] - 0.35) < 1e-6);

  // KeyPose synced from Frame 1 & mirrored with Left/Right swap
  assert.equal(exported.keyPoses[0].audioTimestamp, 2.0);
  assert.equal(exported.keyPoses[0].keypoints[0][2], 1);
  assert.ok(Math.abs(exported.keyPoses[0].keypoints[0][1] - 0.9) < 1e-6);
  assert.equal(exported.keyPoses[0].keypoints[2][2], 0);
  assert.equal(exported.keyPoses[0].keypoints[1][2], 1);
});

test("prepareChoreographyExport excludes any snapshot metadata and keeps serialized export strictly skeleton-only", () => {
  const snapshot = new Blob(["webcam-pixels"], { type: "image/jpeg" });
  const framesWithExtras = [
    {
      audioTimestamp: 1.0,
      keypoints: makeKeypoints({ 0: [0.25, 0.2, 0.9] }),
      snapshot,
    },
  ] as unknown as RecordedFrame[];

  const keyPosesWithExtras = [
    {
      frameIndex: 0,
      audioTimestamp: 1.0,
      keypoints: makeKeypoints({ 0: [0.25, 0.2, 0.9] }),
      snapshot,
    },
  ] as unknown as KeyPose[];

  const exported = prepareChoreographyExport(
    framesWithExtras,
    keyPosesWithExtras,
    { threshold: 0.3, mirrorCamera: false },
  );

  assert.deepEqual(Object.keys(exported), ["version", "frames", "keyPoses"]);
  assert.deepEqual(Object.keys(exported.frames[0]), [
    "audioTimestamp",
    "keypoints",
  ]);
  assert.deepEqual(Object.keys(exported.keyPoses[0]), [
    "frameIndex",
    "audioTimestamp",
    "keypoints",
  ]);
  assert.equal(JSON.stringify(exported).includes("snapshot"), false);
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

  // Sorted chronologically
  assert.equal(exported.keyPoses[0].timestamp, 1.25);
  assert.deepEqual(Object.keys(exported.keyPoses[0]), [
    "timestamp",
    "keypoints",
  ]);
  assert.deepEqual(exported.keyPoses[0].keypoints[0], [0, 1, 1]);

  // Second pose preserves unmirrored coordinates and Left/Right indices
  assert.equal(exported.keyPoses[1].timestamp, 4.5);
  assert.deepEqual(exported.keyPoses[1].keypoints[0], [0.25, 0.2, 1]);
  assert.deepEqual(exported.keyPoses[1].keypoints[9], [0.1, 0.3, 1]);
  assert.deepEqual(exported.keyPoses[1].keypoints[10], [0.7, 0.65, 0]);
});

test("parseChoreographyExportV2 accepts valid v2 keyPoses-only payloads and rejects invalid ones", () => {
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
    { version: 1, frames: [], keyPoses: [] },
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

test("parseAnyChoreographyExport parses both v1 and v2 payloads", () => {
  const v1 = parseAnyChoreographyExport({
    version: 1,
    frames: [{ audioTimestamp: 0, keypoints: makeKeypoints() }],
    keyPoses: [
      { frameIndex: 0, audioTimestamp: 0, keypoints: makeKeypoints() },
    ],
  });
  assert.equal(v1.version, 1);

  const v2 = parseAnyChoreographyExport({
    version: 2,
    keyPoses: [{ timestamp: 1.5, keypoints: makeKeypoints() }],
  });
  assert.equal(v2.version, 2);

  assert.throws(
    () => parseAnyChoreographyExport({ version: 3, keyPoses: [] }),
    /Unsupported choreography version/,
  );
});

test("getChoreographyEndTime returns last frame timestamp or null when empty", () => {
  assert.equal(getChoreographyEndTime([]), null);

  const frames: RecordedFrame[] = [
    { audioTimestamp: 0, keypoints: makeKeypoints() },
    { audioTimestamp: 12.4, keypoints: makeKeypoints() },
    { audioTimestamp: 24.85, keypoints: makeKeypoints() },
  ];
  assert.equal(getChoreographyEndTime(frames), 24.85);

  const zeroFrame: RecordedFrame[] = [
    { audioTimestamp: 0, keypoints: makeKeypoints() },
  ];
  assert.equal(getChoreographyEndTime(zeroFrame), 0);
});

test("resolvePlaybackTick stops and clamps when reaching choreography end time", () => {
  // Before choreography end: continues playing at current time
  assert.deepEqual(resolvePlaybackTick(10.5, 24.85), {
    finished: false,
    time: 10.5,
  });

  // At or past choreography end: finishes and clamps to endTime
  assert.deepEqual(resolvePlaybackTick(24.85, 24.85), {
    finished: true,
    time: 24.85,
  });
  assert.deepEqual(resolvePlaybackTick(25.12, 24.85), {
    finished: true,
    time: 24.85,
  });

  // Zero-second choreography still finishes at >= 0
  assert.deepEqual(resolvePlaybackTick(0.016, 0), {
    finished: true,
    time: 0,
  });

  // Empty choreography (null endTime) defers to audio finish
  assert.deepEqual(resolvePlaybackTick(42.0, null), {
    finished: false,
    time: 42.0,
  });
});

test("resolveTrackDuration returns choreography end time when shorter than audio", () => {
  // Choreography ends at 24.85s, audio is 180s — should return 24.85
  assert.equal(resolveTrackDuration(24.85, 180), 24.85);

  // Choreography at 1s, audio at 60s
  assert.equal(resolveTrackDuration(1, 60), 1);
});

test("resolveTrackDuration clamps to decoded audio when choreography exceeds audio", () => {
  // Choreography end time exceeds decoded audio duration — clamp to audio
  assert.equal(resolveTrackDuration(200, 180), 180);

  // Equal — still returns audio duration
  assert.equal(resolveTrackDuration(180, 180), 180);
});

test("resolveTrackDuration falls back to decoded audio when choreography is null or non-positive", () => {
  // null choreography end time
  assert.equal(resolveTrackDuration(null, 180), 180);

  // Zero choreography end time
  assert.equal(resolveTrackDuration(0, 180), 180);

  // Negative choreography end time
  assert.equal(resolveTrackDuration(-5, 180), 180);

  // Non-finite choreography end time
  assert.equal(resolveTrackDuration(Number.NaN, 180), 180);
  assert.equal(resolveTrackDuration(Number.POSITIVE_INFINITY, 180), 180);
  assert.equal(resolveTrackDuration(Number.NEGATIVE_INFINITY, 180), 180);

  // Non-positive or non-finite decoded audio duration
  assert.equal(resolveTrackDuration(10, 0), 0);
  assert.equal(resolveTrackDuration(10, Number.NaN), 0);
});

test("resolvePublishTrackDuration returns choreography end time when shorter than audio", () => {
  const frames: RecordedFrame[] = [
    { audioTimestamp: 0.5, keypoints: makeKeypoints() },
    { audioTimestamp: 24.85, keypoints: makeKeypoints() },
  ];
  assert.equal(resolvePublishTrackDuration(frames, 180), 24.85);
});

test("resolvePublishTrackDuration clamps to audio when choreography exceeds audio", () => {
  const frames: RecordedFrame[] = [
    { audioTimestamp: 200, keypoints: makeKeypoints() },
  ];
  assert.equal(resolvePublishTrackDuration(frames, 180), 180);
});

test("resolvePublishTrackDuration falls back to audio duration when choreography end time is missing or invalid", () => {
  assert.equal(resolvePublishTrackDuration([], 180), 180);
  assert.equal(resolvePublishTrackDuration([{ audioTimestamp: 0 }], 180), 180);
  assert.equal(resolvePublishTrackDuration([{ audioTimestamp: -5 }], 180), 180);
  assert.equal(
    resolvePublishTrackDuration([{ audioTimestamp: Number.NaN }], 180),
    180,
  );
});

test("resolvePublishTrackDuration uses choreography end time when audio duration is missing or non-positive", () => {
  const frames: RecordedFrame[] = [
    { audioTimestamp: 0, keypoints: makeKeypoints() },
    { audioTimestamp: 24.85, keypoints: makeKeypoints() },
  ];
  assert.equal(resolvePublishTrackDuration(frames, 0), 24.85);
  assert.equal(resolvePublishTrackDuration(frames, -10), 24.85);
  assert.equal(resolvePublishTrackDuration(frames, Number.NaN), 24.85);
});

test("resolvePublishTrackDuration returns positive fallback when both choreography and audio durations are non-positive", () => {
  assert.equal(resolvePublishTrackDuration([], 0), 1);
  assert.equal(resolvePublishTrackDuration([{ audioTimestamp: 0 }], 0), 1);
  assert.equal(
    resolvePublishTrackDuration([{ audioTimestamp: -2 }], Number.NaN),
    1,
  );
  assert.equal(
    resolvePublishTrackDuration(
      [{ audioTimestamp: Number.POSITIVE_INFINITY }],
      0,
    ),
    1,
  );
});
