import assert from "node:assert/strict";
import test from "node:test";
import type { Keypoints } from "@/stores/useMoveNetStore";
import {
  hitTestKeypoint,
  projectPoint,
  toNormalizedCoords,
} from "./canvas-viewport.ts";

test("projectPoint correctly scales and mirrors normalized coordinates", () => {
  // Non-mirrored
  const [x1, y1] = projectPoint(0.25, 0.5, 640, 480, false);
  assert.strictEqual(x1, 160);
  assert.strictEqual(y1, 240);

  // Mirrored: x becomes 1 - 0.25 = 0.75 -> 480
  const [x2, y2] = projectPoint(0.25, 0.5, 640, 480, true);
  assert.strictEqual(x2, 480);
  assert.strictEqual(y2, 240);
});

test("toNormalizedCoords converts client rect coordinates to canvas and normalized space", () => {
  const rect = { left: 100, top: 100, width: 320, height: 240 };
  // Click at (180, 160) -> local is (80, 60), half scale -> canvas is (160, 120)
  const coords = toNormalizedCoords(180, 160, rect, 640, 480, false);
  assert.strictEqual(coords.canvasX, 160);
  assert.strictEqual(coords.canvasY, 120);
  assert.strictEqual(coords.normX, 0.25);
  assert.strictEqual(coords.normY, 0.25);

  // Mirrored
  const mirrored = toNormalizedCoords(180, 160, rect, 640, 480, true);
  assert.strictEqual(mirrored.normX, 0.75);
});

test("hitTestKeypoint detects closest keypoint within hit radius", () => {
  const dummyKp: Keypoints = Array.from({ length: 17 }, () => [0, 0, 0]);
  // Place nose at (0.5, 0.5) with confidence 0.9 -> canvas (320, 240)
  dummyKp[0] = [0.5, 0.5, 0.9];
  // Place right eye at (0.5, 0.6) with confidence 0.9 -> canvas (384, 240)
  dummyKp[1] = [0.5, 0.6, 0.9];

  // Hit test directly on nose
  const hitNose = hitTestKeypoint(320, 240, dummyKp, {
    width: 640,
    height: 480,
    threshold: 0.3,
    mirror: false,
    hitRadius: 14,
  });
  assert.strictEqual(hitNose, 0);

  // Hit test 10px away from nose (within 14px radius)
  const nearNose = hitTestKeypoint(328, 240, dummyKp, {
    width: 640,
    height: 480,
    threshold: 0.3,
    mirror: false,
    hitRadius: 14,
  });
  assert.strictEqual(nearNose, 0);

  // Hit test 25px away from everything (miss)
  const miss = hitTestKeypoint(300, 200, dummyKp, {
    width: 640,
    height: 480,
    threshold: 0.3,
    mirror: false,
    hitRadius: 14,
  });
  assert.strictEqual(miss, null);
});

test("hitTestKeypoint ignores points below threshold unless activeIndex matches", () => {
  const dummyKp: Keypoints = Array.from({ length: 17 }, () => [0.5, 0.5, 0.1]); // score 0.1 < threshold 0.3

  const hitMiss = hitTestKeypoint(320, 240, dummyKp, {
    width: 640,
    height: 480,
    threshold: 0.3,
    mirror: false,
  });
  assert.strictEqual(hitMiss, null);

  const hitActive = hitTestKeypoint(320, 240, dummyKp, {
    width: 640,
    height: 480,
    threshold: 0.3,
    mirror: false,
    activeIndex: 0,
  });
  assert.strictEqual(hitActive, 0);
});
