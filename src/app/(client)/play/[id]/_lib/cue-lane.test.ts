import assert from "node:assert/strict";
import test from "node:test";
import type { Keypoints } from "@/stores/useMoveNetStore";
import { haveSameActiveCueIndices, projectCueSkeleton } from "./cue-lane";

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

test("projectCueSkeleton projects 4:3 viewBox coordinates without mirroring and filters by 0.5 threshold", () => {
  const keypoints = makeEmptyKeypoints();
  // Shoulders [5, 6] are connected by SKELETON_EDGES; left elbow [7] connects to [5]
  keypoints[5] = [0.5, 0.25, 0.8]; // x=0.25 -> 20, y=0.5 -> 30 (non-mirrored)
  keypoints[6] = [0.5, 0.75, 0.5]; // boundary score 0.5 included -> x=60, y=30
  keypoints[7] = [0.75, 0.25, 0.49]; // below 0.5 threshold -> excluded along with [5, 7] edge

  const projection = projectCueSkeleton(keypoints);

  assert.equal(projection.viewBox, "0 0 80 60");

  assert.deepEqual(projection.joints, [
    { index: 5, cx: 20, cy: 30 },
    { index: 6, cx: 60, cy: 30 },
  ]);

  assert.deepEqual(projection.segments, [
    { from: 5, to: 6, x1: 20, y1: 30, x2: 60, y2: 30 },
  ]);
});

test("projectCueSkeleton emits all 16 canonical SKELETON_EDGES when all 17 keypoints meet threshold", () => {
  const keypoints = Array.from({ length: 17 }, (_, i) => [
    0.1 + i * 0.04,
    0.2 + i * 0.03,
    1,
  ]) as Keypoints;

  const projection = projectCueSkeleton(keypoints);
  assert.equal(projection.joints.length, 17);
  assert.equal(projection.segments.length, 16);
});
