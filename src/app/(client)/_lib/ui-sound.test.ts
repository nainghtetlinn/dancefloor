import assert from "node:assert/strict";
import test from "node:test";
import { isPoseTestPath, resolveUiSfxVolume } from "./ui-sound";

test("isPoseTestPath excludes pose-test routes and allows other client routes", () => {
  assert.equal(isPoseTestPath("/pose-test"), true);
  assert.equal(isPoseTestPath("/pose-test/calibrate"), true);
  assert.equal(isPoseTestPath("/"), false);
  assert.equal(isPoseTestPath("/tracks"), false);
  assert.equal(isPoseTestPath("/play/abc"), false);
  assert.equal(isPoseTestPath("/pose-testing"), false);
  assert.equal(isPoseTestPath(null), false);
});

test("resolveUiSfxVolume respects mute, bounds, and non-positive values", () => {
  assert.equal(resolveUiSfxVolume(60, false), 0.6);
  assert.equal(resolveUiSfxVolume(100, false), 1);
  assert.equal(resolveUiSfxVolume(150, false), 1);
  assert.equal(resolveUiSfxVolume(0, false), null);
  assert.equal(resolveUiSfxVolume(-10, false), null);
  assert.equal(resolveUiSfxVolume(Number.NaN, false), null);
  assert.equal(resolveUiSfxVolume(60, true), null);
});
