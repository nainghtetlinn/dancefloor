import assert from "node:assert/strict";
import test from "node:test";
import type { Keypoints } from "@/stores/useMoveNetStore";
import {
  canEnterStudioStep,
  resolveActiveStudioStep,
  STUDIO_CREATE_STEPS,
} from "./studio-create-flow";

function makeKeypoints(): Keypoints {
  return Array.from({ length: 17 }, () => [0.2, 0.5, 0.9]) as Keypoints;
}

test("STUDIO_CREATE_STEPS defines the three authoring steps in order", () => {
  assert.deepEqual(
    STUDIO_CREATE_STEPS.map((s) => s.id),
    ["upload", "editor", "preview"],
  );
  assert.deepEqual(
    STUDIO_CREATE_STEPS.map((s) => s.label),
    ["Upload Video", "Select & Edit Key Poses", "Preview & Publish"],
  );
});

test("canEnterStudioStep and resolveActiveStudioStep enforce video and detected Key Pose prerequisites", () => {
  assert.equal(
    canEnterStudioStep({ targetStep: "upload", hasVideo: false, keyPoses: [] }),
    true,
  );
  assert.equal(
    canEnterStudioStep({ targetStep: "editor", hasVideo: false, keyPoses: [] }),
    false,
  );
  assert.equal(
    canEnterStudioStep({ targetStep: "editor", hasVideo: true, keyPoses: [] }),
    true,
  );
  assert.equal(
    canEnterStudioStep({
      targetStep: "preview",
      hasVideo: true,
      keyPoses: [{ keypoints: null }],
    }),
    false,
  );
  assert.equal(
    canEnterStudioStep({
      targetStep: "preview",
      hasVideo: true,
      keyPoses: [{ keypoints: makeKeypoints() }, { keypoints: null }],
    }),
    false,
  );
  assert.equal(
    canEnterStudioStep({
      targetStep: "preview",
      hasVideo: true,
      keyPoses: [{ keypoints: makeKeypoints() }],
    }),
    true,
  );

  // Fallback when requested step prerequisites are no longer satisfied
  assert.equal(
    resolveActiveStudioStep({
      requestedStep: "preview",
      hasVideo: false,
      keyPoses: [{ keypoints: makeKeypoints() }],
    }),
    "upload",
  );
  assert.equal(
    resolveActiveStudioStep({
      requestedStep: "preview",
      hasVideo: true,
      keyPoses: [{ keypoints: null }],
    }),
    "editor",
  );
  assert.equal(
    resolveActiveStudioStep({
      requestedStep: "preview",
      hasVideo: true,
      keyPoses: [{ keypoints: makeKeypoints() }],
    }),
    "preview",
  );
});
