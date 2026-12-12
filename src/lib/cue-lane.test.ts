import assert from "node:assert/strict";
import test from "node:test";
import type { Keypoints } from "@/stores/useMoveNetStore";
import {
  computeCueAnimationOffsetMs,
  getCachedCueSkeletonProjection,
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

test("projectCueSkeleton builds unified lower-body base layer and layered arms with curved waist and proportional head", () => {
  const keypoints = makeEmptyKeypoints();
  keypoints[0] = [0.18, 0.5, 0.95];
  keypoints[5] = [0.32, 0.6, 0.95];
  keypoints[6] = [0.32, 0.4, 0.95];
  keypoints[7] = [0.45, 0.68, 0.95];
  keypoints[9] = [0.45, 0.5, 0.95]; // left hand in front of torso
  keypoints[8] = [0.45, 0.32, 0.95];
  keypoints[10] = [0.55, 0.28, 0.95];
  keypoints[11] = [0.55, 0.56, 0.95];
  keypoints[12] = [0.55, 0.44, 0.95];
  keypoints[13] = [0.73, 0.58, 0.95];
  keypoints[15] = [0.9, 0.6, 0.95];
  keypoints[14] = [0.73, 0.42, 0.95];
  keypoints[16] = [0.9, 0.4, 0.95];

  const projection = projectCueSkeleton(keypoints);
  assert.ok(projection.headRadius >= 2.6 && projection.headRadius <= 3.9);

  // 3 layers in order: base (torso + both legs), left arm, right arm
  assert.equal(projection.bodyLayers.length, 3);

  const [baseBody, leftArm, rightArm] = projection.bodyLayers;
  // Base body: 1 curved-waist torso path + 4 leg capsules (2 per leg)
  assert.equal(baseBody.outlinePaths.length, 5);
  assert.equal(baseBody.fillPaths.length, 5);
  assert.ok(baseBody.fillPaths[0].d.includes("Q")); // curved waist
  assert.ok((baseBody.fillPaths[0].expandWidth ?? 0) > 0);
  for (const path of baseBody.fillPaths) {
    assert.ok(path.d.startsWith("M"));
    assert.ok(path.d.endsWith("Z"));
    assert.ok(!path.d.includes("NaN"));
  }

  // Arms use open-start outlines (no arc across shoulder/elbow) and closed fills
  for (const arm of [leftArm, rightArm]) {
    assert.equal(arm.outlinePaths.length, 2);
    assert.equal(arm.fillPaths.length, 2);
    for (const path of arm.outlinePaths) {
      assert.ok(path.d.startsWith("M"));
      assert.ok(!path.d.endsWith("Z"));
      assert.ok(!path.d.includes("NaN"));
    }
    for (const path of arm.fillPaths) {
      assert.ok(path.d.startsWith("M"));
      assert.ok(path.d.endsWith("Z"));
      assert.ok(!path.d.includes("NaN"));
    }
  }
});

test("projectCueSkeleton handles partial torso, floating limbs, and overlapping endpoints cleanly", () => {
  // 3 visible torso corners + 1 coincident upper arm + floating right forearm (knee+ankle only)
  const partial = makeEmptyKeypoints();
  partial[5] = [0.3, 0.6, 0.9];
  partial[6] = [0.3, 0.4, 0.9];
  partial[11] = [0.55, 0.55, 0.9];
  partial[7] = [0.3, 0.6, 0.9]; // coincident with shoulder 5
  partial[8] = [0.45, 0.3, 0.9];
  // Detached shin (knee + ankle only, no hip 12) stays in base layer with closed contour
  partial[14] = [0.7, 0.4, 0.9];
  partial[16] = [0.9, 0.4, 0.9];

  const projection = projectCueSkeleton(partial);
  // Base layer (torso triangle + floating shin), left arm (coincident fill only), right arm upper
  assert.equal(projection.bodyLayers.length, 3);

  const [baseBody, coincidentArm, rightUpperArm] = projection.bodyLayers;
  assert.equal(baseBody.fillPaths.length, 2);
  assert.ok(baseBody.outlinePaths[1].d.endsWith("Z"));
  // Coincident open-start upper arm omits inner ring outline while preserving closed fill circle
  assert.equal(coincidentArm.outlinePaths.length, 0);
  assert.equal(coincidentArm.fillPaths.length, 1);
  assert.ok(coincidentArm.fillPaths[0].d.endsWith("Z"));
  // Torso-anchored right upper arm uses open-start outline
  assert.equal(rightUpperArm.outlinePaths.length, 1);
  assert.ok(!rightUpperArm.outlinePaths[0].d.endsWith("Z"));

  // Only nose visible -> no bodyLayers
  const headOnly = makeEmptyKeypoints();
  headOnly[0] = [0.25, 0.5, 0.9];
  assert.deepEqual(projectCueSkeleton(headOnly).bodyLayers, []);
});

test("projectCueSkeleton respects custom confidence threshold for live editor preview", () => {
  const keypoints = makeEmptyKeypoints();
  keypoints[0] = [0.2, 0.5, 0.35];
  keypoints[5] = [0.35, 0.4, 0.9];
  keypoints[7] = [0.5, 0.35, 0.38]; // visible at 0.3 editor threshold, hidden at default 0.5

  const defaultProjection = projectCueSkeleton(keypoints);
  assert.equal(defaultProjection.head, null);
  assert.equal(defaultProjection.bodyLayers.length, 0);

  const editorProjection = projectCueSkeleton(keypoints, 4 / 3, 0.3);
  assert.deepEqual(editorProjection.head, { cx: 40, cy: 12 });
  assert.equal(editorProjection.bodyLayers.length, 1);
  assert.equal(editorProjection.bodyLayers[0].fillPaths.length, 1);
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

test("selectCueMotionKeyframes fades in smoothly at entry with 1.32x arrival burst and strips decorative scale under reduced motion", () => {
  const full = selectCueMotionKeyframes(false);
  assert.equal(full.length, 4);
  assert.equal(full[0].offset, 0);
  assert.equal(full[0].opacity, 0);
  assert.equal(full[0].transform, "scale(0.86)");
  assert.equal(full[1].offset, 0.16);
  assert.equal(full[1].opacity, 1);
  assert.equal(full[1].transform, "scale(1)");
  assert.ok(Math.abs((full[2].offset ?? 0) - 2.5 / 2.85) < 1e-6);
  assert.equal(full[2].opacity, 1);
  assert.equal(full[2].transform, "scale(1)");
  assert.equal(full[2].easing, "cubic-bezier(0.22, 1, 0.36, 1)");
  assert.equal(full[3].offset, 1);
  assert.equal(full[3].opacity, 0);
  assert.equal(full[3].transform, "scale(1.32)");

  const reduced = selectCueMotionKeyframes(true);
  assert.equal(reduced.length, 4);
  for (const frame of reduced) {
    assert.equal(frame.transform, undefined);
  }
  assert.equal(reduced[0].offset, 0);
  assert.equal(reduced[0].opacity, 0);
  assert.equal(reduced[1].offset, 0.16);
  assert.equal(reduced[1].opacity, 1);
  assert.ok(Math.abs((reduced[2].offset ?? 0) - 2.5 / 2.85) < 1e-6);
  assert.equal(reduced[2].opacity, 1);
  assert.equal(reduced[3].offset, 1);
  assert.equal(reduced[3].opacity, 0);
});

test("getCachedCueSkeletonProjection reuses projection per keypoints reference and parameter tuple", () => {
  const keypoints = makeEmptyKeypoints();
  keypoints[0] = [0.2, 0.5, 0.9];
  keypoints[5] = [0.35, 0.4, 0.9];
  keypoints[6] = [0.35, 0.6, 0.9];

  const first = getCachedCueSkeletonProjection(keypoints, 16 / 9, 0.5);
  const second = getCachedCueSkeletonProjection(keypoints, 16 / 9, 0.5);
  const differentAspect = getCachedCueSkeletonProjection(keypoints, 4 / 3, 0.5);

  assert.equal(first, second);
  assert.notEqual(first, differentAspect);
  assert.deepEqual(first, projectCueSkeleton(keypoints, 16 / 9, 0.5));
});
