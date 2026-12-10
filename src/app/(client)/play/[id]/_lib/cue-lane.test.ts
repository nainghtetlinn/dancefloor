import assert from "node:assert/strict";
import test from "node:test";
import type { Keypoints } from "@/stores/useMoveNetStore";
import {
  computeCueAnimationOffsetMs,
  hasCueArrivalCrossing,
  haveSameActiveCueIndices,
  projectCueSkeleton,
  selectCueMotionKeyframes,
  shouldResyncCueDrift,
} from "./cue-lane";

test("haveSameActiveCueIndices returns true only when active cue index sequences match", () => {
  const shared = [{ index: 0 }, { index: 1 }];
  assert.equal(haveSameActiveCueIndices(shared, shared), true);
  assert.equal(haveSameActiveCueIndices([], []), true);
  assert.equal(
    haveSameActiveCueIndices(
      [{ index: 1 }, { index: 2 }],
      [{ index: 1 }, { index: 2 }],
    ),
    true,
  );

  // Entering or exiting a cue changes length
  assert.equal(
    haveSameActiveCueIndices([{ index: 1 }], [{ index: 1 }, { index: 2 }]),
    false,
  );
  assert.equal(
    haveSameActiveCueIndices([{ index: 1 }, { index: 2 }], [{ index: 2 }]),
    false,
  );

  // Same length with different cue indices must trigger an update
  assert.equal(haveSameActiveCueIndices([{ index: 1 }], [{ index: 2 }]), false);
  assert.equal(
    haveSameActiveCueIndices(
      [{ index: 0 }, { index: 2 }],
      [{ index: 0 }, { index: 3 }],
    ),
    false,
  );
});

function makeEmptyKeypoints(): Keypoints {
  return Array.from({ length: 17 }, () => [0, 0, 0]) as Keypoints;
}

test("projectCueSkeleton projects 4:3 viewBox coordinates without mirroring, extracts nose as head, and excludes eyes/ears", () => {
  const keypoints = makeEmptyKeypoints();
  // Nose [0] becomes head; eyes/ears [1..4] are excluded even at confidence 1
  keypoints[0] = [0.25, 0.5, 0.9]; // x=0.5 -> 40, y=0.25 -> 15
  keypoints[1] = [0.2, 0.45, 1];
  keypoints[2] = [0.2, 0.55, 1];
  keypoints[3] = [0.22, 0.4, 1];
  keypoints[4] = [0.22, 0.6, 1];
  // Shoulders [5, 6] are connected by SKELETON_EDGES; left elbow [7] connects to [5]
  keypoints[5] = [0.5, 0.25, 0.8]; // x=0.25 -> 20, y=0.5 -> 30 (non-mirrored)
  keypoints[6] = [0.5, 0.75, 0.5]; // boundary score 0.5 included -> x=60, y=30
  keypoints[7] = [0.75, 0.25, 0.49]; // below 0.5 threshold -> excluded along with [5, 7] edge

  const projection = projectCueSkeleton(keypoints);

  assert.equal(projection.viewBox, "0 0 80 60");
  assert.deepEqual(projection.head, { cx: 40, cy: 15 });

  assert.deepEqual(projection.joints, [
    { index: 5, cx: 20, cy: 30 },
    { index: 6, cx: 60, cy: 30 },
  ]);

  assert.deepEqual(projection.segments, [
    { from: 5, to: 6, x1: 20, y1: 30, x2: 60, y2: 30 },
  ]);
});

test("projectCueSkeleton emits head and all 12 body joints/edges when all 17 keypoints meet threshold", () => {
  const keypoints = Array.from({ length: 17 }, (_, i) => [
    0.1 + i * 0.04,
    0.2 + i * 0.03,
    1,
  ]) as Keypoints;

  const projection = projectCueSkeleton(keypoints);
  assert.deepEqual(projection.head, { cx: 0.2 * 80, cy: 0.1 * 60 });
  assert.equal(projection.joints.length, 12);
  assert.ok(projection.joints.every((joint) => joint.index >= 5));
  assert.equal(projection.segments.length, 12);
  assert.ok(
    projection.segments.every(
      (segment) => segment.from >= 5 && segment.to >= 5,
    ),
  );
});

test("projectCueSkeleton sets head to null when nose is below confidence threshold", () => {
  const keypoints = makeEmptyKeypoints();
  keypoints[0] = [0.25, 0.5, 0.49];

  const projection = projectCueSkeleton(keypoints);
  assert.equal(projection.head, null);
  assert.deepEqual(projection.joints, []);
  assert.deepEqual(projection.segments, []);
});

test("projectCueSkeleton preserves aspect-correct viewBox proportions across landscape, portrait, and square videos", () => {
  const keypoints = makeEmptyKeypoints();
  keypoints[0] = [0.25, 0.5, 0.9];
  keypoints[5] = [0.5, 0.25, 0.9];
  keypoints[6] = [0.5, 0.75, 0.9];

  const wide = projectCueSkeleton(keypoints, 16 / 9);
  assert.equal(wide.viewBox, "0 0 106.67 60");
  assert.ok(Math.abs((wide.head?.cx ?? 0) - 53.335) < 0.02);
  assert.equal(wide.head?.cy, 15);

  const portrait = projectCueSkeleton(keypoints, 9 / 16);
  assert.equal(portrait.viewBox, "0 0 33.75 60");
  assert.equal(portrait.head?.cx, 16.875);
  assert.equal(portrait.head?.cy, 15);
  assert.equal(portrait.joints[0].cx, 8.4375);
  assert.equal(portrait.joints[1].cx, 25.3125);

  const square = projectCueSkeleton(keypoints, 1);
  assert.equal(square.viewBox, "0 0 60 60");
  assert.equal(square.head?.cx, 30);

  // Non-positive or non-finite aspect ratio falls back to 4:3
  assert.equal(projectCueSkeleton(keypoints, 0).viewBox, "0 0 80 60");
  assert.equal(projectCueSkeleton(keypoints, Number.NaN).viewBox, "0 0 80 60");
});

test("computeCueAnimationOffsetMs positions early-Track and mid-window cues along the 2850ms timeline", () => {
  // Early Key Pose at 1.0s when playbackTime is 0s -> (0 - (1.0 - 2.5)) * 1000 = 1500ms
  assert.equal(
    computeCueAnimationOffsetMs({
      playbackTimeSec: 0,
      poseAudioTimestampSec: 1.0,
    }),
    1500,
  );

  // Cue just entering the 2.5s lead-in window -> 0ms
  assert.equal(
    computeCueAnimationOffsetMs({
      playbackTimeSec: 2.5,
      poseAudioTimestampSec: 5.0,
    }),
    0,
  );

  // Cue arriving at Hit-Zone -> 2500ms
  assert.equal(
    computeCueAnimationOffsetMs({
      playbackTimeSec: 5.0,
      poseAudioTimestampSec: 5.0,
    }),
    2500,
  );

  // Cue exiting Hit-Zone -> 2850ms max, clamped at bounds
  const exitOffset = computeCueAnimationOffsetMs({
    playbackTimeSec: 5.35,
    poseAudioTimestampSec: 5.0,
  });
  assert.ok(Math.abs(exitOffset - 2850) < 1e-9);
  assert.equal(
    computeCueAnimationOffsetMs({
      playbackTimeSec: 6.0,
      poseAudioTimestampSec: 5.0,
    }),
    2850,
  );
  assert.equal(
    computeCueAnimationOffsetMs({
      playbackTimeSec: 1.0,
      poseAudioTimestampSec: 5.0,
    }),
    0,
  );
  assert.equal(
    computeCueAnimationOffsetMs({
      playbackTimeSec: Number.NaN,
      poseAudioTimestampSec: 1.0,
    }),
    0,
  );
});

test("shouldResyncCueDrift gates WAAPI re-sync strictly when drift exceeds 32ms", () => {
  // Within or exactly at 32ms threshold -> leave compositor animation undisturbed
  assert.equal(
    shouldResyncCueDrift({
      animationCurrentTimeMs: 1000,
      expectedOffsetMs: 1000,
    }),
    false,
  );
  assert.equal(
    shouldResyncCueDrift({
      animationCurrentTimeMs: 1000,
      expectedOffsetMs: 1032,
    }),
    false,
  );
  assert.equal(
    shouldResyncCueDrift({
      animationCurrentTimeMs: 1032,
      expectedOffsetMs: 1000,
    }),
    false,
  );

  // Exceeding 32ms in either direction -> re-sync required
  assert.equal(
    shouldResyncCueDrift({
      animationCurrentTimeMs: 1000,
      expectedOffsetMs: 1032.1,
    }),
    true,
  );
  assert.equal(
    shouldResyncCueDrift({
      animationCurrentTimeMs: 1032.1,
      expectedOffsetMs: 1000,
    }),
    true,
  );

  // Non-finite or null/undefined values are ignored safely
  assert.equal(
    shouldResyncCueDrift({
      animationCurrentTimeMs: null,
      expectedOffsetMs: 1000,
    }),
    false,
  );
  assert.equal(
    shouldResyncCueDrift({
      animationCurrentTimeMs: Number.NaN,
      expectedOffsetMs: 1000,
    }),
    false,
  );
});

test("hasCueArrivalCrossing triggers only when an active cue crosses timeRemaining <= 0", () => {
  // Approaching cue (timeRemaining > 0) has not arrived yet
  assert.equal(
    hasCueArrivalCrossing(
      [{ index: 0, timeRemaining: 0.05 }],
      [{ index: 0, timeRemaining: 0.01 }],
    ),
    false,
  );

  // Cue crosses from > 0 to <= 0 -> fires arrival pulse
  assert.equal(
    hasCueArrivalCrossing(
      [{ index: 0, timeRemaining: 0.01 }],
      [{ index: 0, timeRemaining: 0 }],
    ),
    true,
  );
  assert.equal(
    hasCueArrivalCrossing(
      [{ index: 0, timeRemaining: 0.01 }],
      [{ index: 0, timeRemaining: -0.012 }],
    ),
    true,
  );

  // Subsequent exit frames (already <= 0) must not re-fire
  assert.equal(
    hasCueArrivalCrossing(
      [{ index: 0, timeRemaining: -0.012 }],
      [{ index: 0, timeRemaining: -0.03 }],
    ),
    false,
  );

  // Empty previous state (e.g., resume or restart while a cue is <= 0) must not fire spuriously
  assert.equal(
    hasCueArrivalCrossing([], [{ index: 0, timeRemaining: -0.05 }]),
    false,
  );
});

test("selectCueMotionKeyframes includes 8px settle and 0.8..1.32 scale normally and strips them under reduced motion", () => {
  const full = selectCueMotionKeyframes(false);
  assert.equal(full.length, 4);
  assert.equal(full[0].opacity, 0);
  assert.equal(full[0].transform, "translate3d(0, 8px, 0) scale(0.8)");
  assert.ok(Math.abs((full[1].offset ?? 0) - (0.22 * 2.5) / 2.85) < 1e-6);
  assert.equal(full[1].opacity, 1);
  assert.equal(full[1].transform, "translate3d(0, 0, 0) scale(1)");
  assert.ok(Math.abs((full[2].offset ?? 0) - 2.5 / 2.85) < 1e-6);
  assert.equal(full[2].opacity, 1);
  assert.equal(full[3].offset, 1);
  assert.equal(full[3].opacity, 0);
  assert.equal(full[3].transform, "translate3d(0, 0, 0) scale(1.32)");

  const reduced = selectCueMotionKeyframes(true);
  assert.equal(reduced.length, 4);
  for (const frame of reduced) {
    assert.equal(frame.transform, undefined);
  }
  assert.equal(reduced[0].opacity, 0);
  assert.equal(reduced[1].opacity, 1);
  assert.equal(reduced[2].opacity, 1);
  assert.equal(reduced[3].opacity, 0);
});
