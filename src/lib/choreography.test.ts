import assert from "node:assert/strict";
import test from "node:test";
import type { Keypoints } from "@/stores/useMoveNetStore";
import {
  CHOREOGRAPHY_VERSION,
  computeKeyPoseCueTransform,
  computePlayStageLayout,
  getActiveKeyPoseCues,
  getChoreographyEndTime,
  interpolateFrameAtTime,
  type KeyPose,
  parseChoreographyExport,
  prepareChoreographyExport,
  type RecordedFrame,
  resolvePlaybackTick,
  resolvePublishTrackDuration,
  resolveTrackDuration,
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

test("computePlayStageLayout spans full-screen Main Stage with overlapping bottom 24% Cue Lane", () => {
  const layout = computePlayStageLayout(800, 520);

  assert.equal(layout.mainStage.left, 0);
  assert.equal(layout.mainStage.top, 0);
  assert.equal(layout.mainStage.right, layout.width);
  assert.equal(layout.mainStage.bottom, layout.height);
  assert.equal(layout.mainStage.width, 800);
  assert.equal(layout.mainStage.height, 520);

  assert.ok(layout.cueLane.top < layout.mainStage.bottom);
  assert.equal(layout.cueLane.height, Math.round(520 * 0.24));
  assert.ok(layout.cueLane.left >= layout.width * 0.5);
  assert.equal(layout.cueLane.right, layout.width);
  assert.equal(layout.cueLane.bottom, layout.height);

  assert.equal(layout.poseBox.width, Math.round(520 * (4 / 3)));
  assert.equal(layout.poseBox.height, 520);
  assert.ok(layout.poseBox.left >= 0 && layout.poseBox.right <= layout.width);
  assert.equal(layout.poseBox.top, 0);
  assert.equal(layout.poseBox.bottom, layout.height);

  assert.equal(layout.hitZoneCenterX, Math.round(layout.width * 0.75));
  assert.ok(
    layout.hitZoneCenterX - layout.hitZoneRadius >= layout.cueLane.left,
  );
  assert.ok(
    layout.hitZoneRadius > 0 &&
      layout.hitZoneRadius < layout.cuePoseHeight * 0.45,
  );
  assert.ok(layout.cueStartCenterX > layout.hitZoneCenterX);
  assert.ok(layout.cueStartCenterX <= layout.cueLane.right);
  assert.ok(layout.cuePoseHeight * 1.32 <= layout.cueLane.height);
});

test("computePlayStageLayout places Hit-Zone at 75% on desktop and 50% on smaller viewports", () => {
  const desktop = computePlayStageLayout(1440, 760);
  assert.equal(desktop.hitZoneCenterX, Math.round(1440 * 0.75));

  const tabletBoundary = computePlayStageLayout(768, 1024);
  assert.equal(tabletBoundary.hitZoneCenterX, Math.round(768 * 0.75));
  assert.ok(tabletBoundary.cueStartCenterX > tabletBoundary.hitZoneCenterX);

  const mobile = computePlayStageLayout(767, 900);
  assert.equal(mobile.hitZoneCenterX, Math.round(767 * 0.5));
});

test("computePlayStageLayout maximizes unpadded 4:3 poseBox and overlapping Cue Lane bounds across viewports", () => {
  const viewports = [
    {
      label: "widescreen desktop",
      width: 1440,
      height: 760,
      expectedPoseW: Math.round(760 * (4 / 3)),
      expectedPoseH: 760,
    },
    {
      label: "compact height",
      width: 1024,
      height: 420,
      expectedPoseW: Math.round(420 * (4 / 3)),
      expectedPoseH: 420,
    },
    {
      label: "tall tablet boundary",
      width: 768,
      height: 1024,
      expectedPoseW: 768,
      expectedPoseH: Math.round(768 * (3 / 4)),
    },
    {
      label: "narrow portrait",
      width: 360,
      height: 680,
      expectedPoseW: 360,
      expectedPoseH: Math.round(360 * (3 / 4)),
    },
  ];

  for (const vp of viewports) {
    const layout = computePlayStageLayout(vp.width, vp.height);
    assert.equal(layout.mainStage.left, 0, `${vp.label}: mainStage left`);
    assert.equal(layout.mainStage.top, 0, `${vp.label}: mainStage top`);
    assert.equal(
      layout.mainStage.width,
      vp.width,
      `${vp.label}: mainStage width`,
    );
    assert.equal(
      layout.mainStage.height,
      vp.height,
      `${vp.label}: mainStage height`,
    );
    assert.ok(
      layout.cueLane.top < layout.mainStage.bottom &&
        layout.cueLane.bottom === vp.height,
      `${vp.label}: cueLane does not overlap bottom of mainStage`,
    );
    assert.equal(
      layout.poseBox.width,
      vp.expectedPoseW,
      `${vp.label}: poseBox width is not maximized`,
    );
    assert.equal(
      layout.poseBox.height,
      vp.expectedPoseH,
      `${vp.label}: poseBox height is not maximized`,
    );
    assert.ok(
      layout.poseBox.left >= 0 &&
        layout.poseBox.top >= 0 &&
        layout.poseBox.right <= vp.width &&
        layout.poseBox.bottom <= vp.height,
      `${vp.label}: poseBox overflows stage bounds`,
    );
    const poseAspect = layout.poseBox.width / layout.poseBox.height;
    assert.ok(
      Math.abs(poseAspect - 4 / 3) < 0.02,
      `${vp.label}: poseBox aspect ratio ${poseAspect} is not 4:3`,
    );
    assert.ok(
      layout.hitZoneCenterX - layout.hitZoneRadius >= layout.cueLane.left,
      `${vp.label}: hitZone overflows cueLane left`,
    );
    assert.ok(
      layout.cueStartCenterX > layout.hitZoneCenterX &&
        layout.cueStartCenterX <= layout.cueLane.right,
      `${vp.label}: cueStartCenterX out of cueLane travel bounds`,
    );
    assert.ok(
      layout.cuePoseHeight * 1.32 <= layout.cueLane.height,
      `${vp.label}: scaled exit cue exceeds cueLane height`,
    );
  }

  const empty = computePlayStageLayout(0, 0);
  assert.equal(empty.width, 0);
  assert.equal(empty.height, 0);
  assert.equal(empty.mainStage.height, 0);
  assert.equal(empty.poseBox.width, 0);
  assert.equal(empty.poseBox.height, 0);
  assert.equal(empty.cueLane.height, 0);
});

test("computeKeyPoseCueTransform bounds enter/exit scale, alpha, and right-to-left travel", () => {
  const layout = computePlayStageLayout(800, 520);
  const pose: KeyPose = {
    frameIndex: 1,
    audioTimestamp: 5.0,
    keypoints: makeKeypoints(),
  };

  const atStart = computeKeyPoseCueTransform(
    { pose, index: 0, timeRemaining: 2.5, progress: 0, exitProgress: 0 },
    layout,
  );
  assert.equal(atStart.centerX, layout.cueStartCenterX);
  assert.ok(Math.abs(atStart.scale - 0.8) < 1e-6);
  assert.equal(atStart.alpha, 0);
  assert.equal(atStart.isExiting, false);
  assert.equal(atStart.hitPulse, 0);

  const midLeadIn = computeKeyPoseCueTransform(
    { pose, index: 0, timeRemaining: 1.25, progress: 0.5, exitProgress: 0 },
    layout,
  );
  assert.ok(
    Math.abs(
      midLeadIn.centerX -
        (layout.cueStartCenterX + layout.hitZoneCenterX) * 0.5,
    ) < 1e-6,
  );
  assert.equal(midLeadIn.scale, 1);
  assert.equal(midLeadIn.alpha, 1);
  assert.equal(midLeadIn.hitPulse, 0);

  const atHit = computeKeyPoseCueTransform(
    { pose, index: 0, timeRemaining: 0, progress: 1, exitProgress: 0 },
    layout,
  );
  assert.equal(atHit.centerX, layout.hitZoneCenterX);
  assert.equal(atHit.scale, 1);
  assert.equal(atHit.alpha, 1);
  assert.equal(atHit.hitPulse, 1);

  const midExit = computeKeyPoseCueTransform(
    { pose, index: 0, timeRemaining: -0.175, progress: 1, exitProgress: 0.5 },
    layout,
  );
  assert.equal(midExit.isExiting, true);
  assert.ok(midExit.scale > 1 && midExit.scale < 1.32);
  assert.ok(midExit.alpha > 0 && midExit.alpha < 1);
  assert.ok(midExit.hitPulse > 0 && midExit.hitPulse < 1);

  const atEnd = computeKeyPoseCueTransform(
    { pose, index: 0, timeRemaining: -0.35, progress: 1, exitProgress: 1 },
    layout,
  );
  assert.ok(Math.abs(atEnd.scale - 1.32) < 1e-6);
  assert.equal(atEnd.alpha, 0);
  assert.equal(atEnd.hitPulse, 0);

  // Out-of-range inputs remain bounded
  const clampedLow = computeKeyPoseCueTransform(
    { pose, index: 0, timeRemaining: 5, progress: -1, exitProgress: -0.5 },
    layout,
  );
  assert.ok(clampedLow.scale >= 0.8 && clampedLow.scale <= 1.32);
  assert.ok(clampedLow.alpha >= 0 && clampedLow.alpha <= 1);
  assert.ok(clampedLow.hitPulse >= 0 && clampedLow.hitPulse <= 1);

  const clampedHigh = computeKeyPoseCueTransform(
    { pose, index: 0, timeRemaining: -5, progress: 2, exitProgress: 2 },
    layout,
  );
  assert.ok(clampedHigh.scale >= 0.8 && clampedHigh.scale <= 1.32);
  assert.ok(clampedHigh.alpha >= 0 && clampedHigh.alpha <= 1);
  assert.ok(clampedHigh.hitPulse >= 0 && clampedHigh.hitPulse <= 1);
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
