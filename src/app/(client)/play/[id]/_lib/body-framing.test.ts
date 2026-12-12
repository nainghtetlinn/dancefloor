import assert from "node:assert/strict";
import test from "node:test";
import type { VideoKeyPose } from "@/lib/choreography";
import type { Keypoints } from "@/stores/useMoveNetStore";
import {
  type BodyFramingProfile,
  classifyFramingProfile,
  evaluateFramingAlignment,
  FRAMING_LOCK_IN_MS,
  getFramingSilhouetteKeypoints,
  INITIAL_FRAMING_LOCK_IN_STATE,
  normalizeFramingKeypoints,
  projectFramingSilhouette,
  stepFramingLockIn,
} from "./body-framing";

function makeKeypointsWithValidIndices(
  indices: readonly number[],
  score = 1,
): Keypoints {
  const kps = Array.from({ length: 17 }, () => [0, 0, 0]) as Keypoints;
  for (const idx of indices) {
    kps[idx] = [0.5, 0.5, score];
  }
  return kps;
}

function makePose(
  timestamp: number,
  indices: readonly number[],
  score = 1,
): VideoKeyPose {
  return {
    timestamp,
    keypoints: makeKeypointsWithValidIndices(indices, score),
  };
}

test("classifyFramingProfile classifies empty, full-body, waist-up, and chest-up keyPoses", () => {
  // Empty keyPoses falls back to full-body
  assert.equal(classifyFramingProfile([]), "full-body");

  // Any pose with a valid knee (13/14) or ankle (15/16) requires full-body
  assert.equal(
    classifyFramingProfile([
      makePose(1, [0, 5, 6, 7, 8, 9, 10]),
      makePose(2, [0, 5, 6, 13]),
    ]),
    "full-body",
  );
  assert.equal(
    classifyFramingProfile([makePose(1, [0, 5, 6, 16])]),
    "full-body",
  );

  // Knees and ankles absent/below threshold with at least one valid hip (11/12) -> half-body-waist
  const belowThresholdKnee = makePose(1, [0, 5, 6, 11, 12]);
  belowThresholdKnee.keypoints[13] = [0.7, 0.45, 0.25];
  assert.equal(
    classifyFramingProfile([
      makePose(0.5, [0, 5, 6, 9, 10]),
      belowThresholdKnee,
    ]),
    "half-body-waist",
  );

  // Only a single valid hip still triggers half-body-waist
  assert.equal(
    classifyFramingProfile([makePose(1, [0, 5, 6, 12])]),
    "half-body-waist",
  );

  // Hips, knees, and ankles all absent/below threshold -> half-body-chest
  const belowThresholdHip = makePose(1, [0, 5, 6, 7, 8, 9, 10]);
  belowThresholdHip.keypoints[11] = [0.6, 0.45, 0.29];
  assert.equal(
    classifyFramingProfile([makePose(0.5, [0, 5, 6]), belowThresholdHip]),
    "half-body-chest",
  );

  // Mostly half-body Key Poses (even with minority full-body outliers) use a half-body profile
  assert.equal(
    classifyFramingProfile([
      makePose(1, [0, 5, 6, 7, 8, 9, 10]),
      makePose(2, [0, 5, 6, 7, 8, 9, 10]),
      makePose(3, [0, 5, 6, 13, 15]),
    ]),
    "half-body-chest",
  );
  assert.equal(
    classifyFramingProfile([
      makePose(1, [0, 5, 6, 11, 12]),
      makePose(2, [0, 5, 6, 11, 12]),
      makePose(3, [0, 5, 6, 7, 8, 9, 10]),
      makePose(4, [0, 5, 6, 13, 15]),
    ]),
    "half-body-waist",
  );
  // Half-body waist/chest tie when mostly half-body resolves to waist-up so hips stay framed
  assert.equal(
    classifyFramingProfile([
      makePose(1, [0, 5, 6, 11, 12]),
      makePose(2, [0, 5, 6, 7, 8, 9, 10]),
      makePose(3, [0, 5, 6, 14]),
    ]),
    "half-body-waist",
  );
  // Half-body vs full-body 50/50 tie or full-body majority resolves to full-body
  assert.equal(
    classifyFramingProfile([
      makePose(1, [0, 5, 6, 13]),
      makePose(2, [0, 5, 6, 14]),
      makePose(3, [0, 5, 6, 7, 8, 9, 10]),
    ]),
    "full-body",
  );
});

const SYMMETRIC_PAIRS: readonly [number, number][] = [
  [5, 6],
  [7, 8],
  [9, 10],
  [11, 12],
  [13, 14],
  [15, 16],
];

test("getFramingSilhouetteKeypoints produces centered neutral standing coordinates across aspect ratios", () => {
  const expectedActiveByProfile: Record<BodyFramingProfile, number[]> = {
    "full-body": [0, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16],
    "half-body-waist": [0, 5, 6, 7, 8, 9, 10, 11, 12],
    "half-body-chest": [0, 5, 6, 7, 8, 9, 10],
  };

  for (const aspectRatio of [4 / 3, 16 / 9, 9 / 16]) {
    for (const profile of [
      "full-body",
      "half-body-waist",
      "half-body-chest",
    ] as const) {
      const kps = getFramingSilhouetteKeypoints(profile, aspectRatio);
      const activeSet = new Set(expectedActiveByProfile[profile]);

      assert.equal(kps.length, 17);
      assert.equal(kps[0][1], 0.5);

      for (let i = 0; i < 17; i++) {
        const [y, x, score] = kps[i];
        if (activeSet.has(i)) {
          assert.equal(
            score,
            1,
            `expected active joint ${i} for ${profile} at aspect ${aspectRatio}`,
          );
          assert.ok(y >= 0.1 && y <= 0.9, `y out of safe bounds at ${i}: ${y}`);
          assert.ok(
            x >= 0.08 && x <= 0.92,
            `x out of safe bounds at ${i}: ${x}`,
          );
        } else {
          assert.equal(
            score,
            0,
            `expected inactive joint ${i} for ${profile} at aspect ${aspectRatio}`,
          );
        }
      }

      for (const [leftIdx, rightIdx] of SYMMETRIC_PAIRS) {
        if (!activeSet.has(leftIdx)) continue;
        assert.equal(kps[leftIdx][0], kps[rightIdx][0]);
        assert.ok(Math.abs(kps[leftIdx][1] + kps[rightIdx][1] - 1) < 1e-6);
      }
    }
  }
});

function parsePathCoordinates(d: string): Array<{ x: number; y: number }> {
  const coords: Array<{ x: number; y: number }> = [];
  const commandRegex = /([MLQA])([^MLQAZ]*)/g;
  for (const match of d.matchAll(commandRegex)) {
    const cmd = match[1];
    const pairs = [
      ...match[2].matchAll(/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g),
    ];
    if (cmd === "A") {
      const end = pairs.at(-1);
      if (end) {
        coords.push({ x: Number(end[1]), y: Number(end[2]) });
      }
      continue;
    }
    for (const pair of pairs) {
      coords.push({ x: Number(pair[1]), y: Number(pair[2]) });
    }
  }
  return coords;
}

test("projectFramingSilhouette builds aspect-matched SVG curved body layers within viewBox bounds", () => {
  for (const aspectRatio of [4 / 3, 16 / 9, 9 / 16]) {
    for (const profile of [
      "full-body",
      "half-body-waist",
      "half-body-chest",
    ] as const) {
      const projection = projectFramingSilhouette(profile, aspectRatio);
      assert.equal(projection.height, 60);
      assert.equal(
        projection.viewBox,
        `0 0 ${projection.width} ${projection.height}`,
      );
      assert.ok(projection.head !== null);
      assert.ok(
        Math.abs((projection.head?.cx ?? 0) - projection.width / 2) < 0.05,
      );
      assert.ok(
        (projection.head?.cy ?? 0) - projection.headRadius > 0,
        `head clips top edge for ${profile} at aspect ${aspectRatio}`,
      );
      // Base torso (or torso+legs) layer plus 2 arm layers
      assert.equal(projection.bodyLayers.length, 3);
      // Torso base layer should contain a curved path (Q) for all 3 profiles
      assert.ok(
        projection.bodyLayers[0].fillPaths.some((p) => p.d.includes("Q")),
        `expected curved torso path for ${profile}`,
      );
      for (const layer of projection.bodyLayers) {
        for (const path of layer.fillPaths) {
          const coords = parsePathCoordinates(path.d);
          assert.ok(coords.length > 0);
          for (const pt of coords) {
            assert.ok(
              pt.x > 0 && pt.x < projection.width,
              `x=${pt.x} outside (0, ${projection.width}) for ${profile} at ${aspectRatio}`,
            );
            assert.ok(
              pt.y > 0 && pt.y < projection.height,
              `y=${pt.y} outside (0, ${projection.height}) for ${profile} at ${aspectRatio}`,
            );
          }
        }
      }
    }
  }

  // Full-body base layer includes torso + 4 leg segments (1 torso + 4 capsules = 5 paths);
  // half-body profiles include only torso in base layer (1 path)
  assert.equal(
    projectFramingSilhouette("full-body", 4 / 3).bodyLayers[0].fillPaths.length,
    5,
  );
  assert.equal(
    projectFramingSilhouette("half-body-waist", 4 / 3).bodyLayers[0].fillPaths
      .length,
    1,
  );
  assert.equal(
    projectFramingSilhouette("half-body-chest", 4 / 3).bodyLayers[0].fillPaths
      .length,
    1,
  );
});

test("evaluateFramingAlignment normalizes mirrorCamera and enforces required joints per profile", () => {
  // Null or undetected frame prompts to show the required body coverage
  assert.deepEqual(
    evaluateFramingAlignment(null, "full-body", { mirrorCamera: true }),
    {
      isAligned: false,
      hint: "Show full body",
    },
  );
  assert.deepEqual(
    evaluateFramingAlignment(null, "half-body-waist", { mirrorCamera: true }),
    { isAligned: false, hint: "Show upper body" },
  );
  assert.deepEqual(
    evaluateFramingAlignment(null, "half-body-chest", { mirrorCamera: false }),
    { isAligned: false, hint: "Show upper body" },
  );

  // Full-body missing an ankle fails with "Show full body"
  const missingAnkle = getFramingSilhouetteKeypoints("full-body");
  missingAnkle[15] = [0.87, 0.56, 0.2];
  assert.deepEqual(
    evaluateFramingAlignment(missingAnkle, "full-body", {
      mirrorCamera: false,
      threshold: 0.3,
    }),
    { isAligned: false, hint: "Show full body" },
  );

  // Waist-up passes with knees/ankles absent, fails if hip is missing
  const waistPose = getFramingSilhouetteKeypoints("half-body-waist");
  assert.deepEqual(
    evaluateFramingAlignment(waistPose, "half-body-waist", {
      mirrorCamera: false,
      threshold: 0.3,
    }),
    { isAligned: true, hint: "Hold still..." },
  );
  waistPose[11] = [0.8, 0.58, 0.1];
  assert.deepEqual(
    evaluateFramingAlignment(waistPose, "half-body-waist", {
      mirrorCamera: false,
      threshold: 0.3,
    }),
    { isAligned: false, hint: "Show upper body" },
  );

  // Chest-up passes with hips/knees/ankles absent
  const chestPose = getFramingSilhouetteKeypoints("half-body-chest");
  assert.deepEqual(
    evaluateFramingAlignment(chestPose, "half-body-chest", {
      mirrorCamera: false,
      threshold: 0.3,
    }),
    { isAligned: true, hint: "Hold still..." },
  );

  // Mirror normalization flips x -> 1 - x and swaps Left/Right indices when mirrorCamera is true
  const rawAsymmetric = getFramingSilhouetteKeypoints("half-body-chest");
  rawAsymmetric[5] = [0.45, 0.3, 0.9]; // raw Left Shoulder
  rawAsymmetric[6] = [0.45, 0.6, 0.8]; // raw Right Shoulder
  const unmirrored = normalizeFramingKeypoints(rawAsymmetric, false);
  const mirrored = normalizeFramingKeypoints(rawAsymmetric, true);
  assert.ok(unmirrored !== null && mirrored !== null);
  assert.equal(unmirrored[5][1], 0.3);
  // Mirrored Left Shoulder (5) comes from raw Right Shoulder (6) with x -> 1 - 0.6 = 0.4
  assert.ok(Math.abs(mirrored[5][1] - 0.4) < 1e-6);
  // Mirrored Right Shoulder (6) comes from raw Left Shoulder (5) with x -> 1 - 0.3 = 0.7
  assert.ok(Math.abs(mirrored[6][1] - 0.7) < 1e-6);

  // Raw frame with a single low-confidence Left Wrist (index 9) mirrored from Right Wrist (index 10):
  // when mirrorCamera: true and raw index 9 is valid while raw index 10 is invalid,
  // screen-space index 10 comes from raw index 9 (valid) and screen-space index 9 comes from raw index 10 (invalid).
  const asymmetricRaw = getFramingSilhouetteKeypoints("half-body-chest");
  asymmetricRaw[9] = [0.84, 0.66, 0.9];
  asymmetricRaw[10] = [0.84, 0.34, 0.1];
  assert.deepEqual(
    evaluateFramingAlignment(asymmetricRaw, "half-body-chest", {
      mirrorCamera: true,
      threshold: 0.3,
    }),
    { isAligned: false, hint: "Show upper body" },
  );
});

function scaleAndTranslatePose(
  keypoints: Keypoints,
  scaleY: number,
  offsetX = 0,
  offsetY = 0,
): Keypoints {
  return keypoints.map(([y, x, score]) =>
    score > 0
      ? [
          0.5 + (y - 0.5) * scaleY + offsetY,
          0.5 + (x - 0.5) * scaleY + offsetX,
          score,
        ]
      : [y, x, score],
  ) as Keypoints;
}

test("evaluateFramingAlignment prioritizes missing > edge-clipped > distance > centering", () => {
  const full = getFramingSilhouetteKeypoints("full-body");
  assert.deepEqual(
    evaluateFramingAlignment(full, "full-body", { mirrorCamera: false }),
    { isAligned: true, hint: "Hold still..." },
  );

  // Too far (small span) -> "Move closer"
  const tooFarFull = scaleAndTranslatePose(full, 0.5);
  assert.deepEqual(
    evaluateFramingAlignment(tooFarFull, "full-body", { mirrorCamera: false }),
    { isAligned: false, hint: "Move closer" },
  );
  const tooFarWaist = scaleAndTranslatePose(
    getFramingSilhouetteKeypoints("half-body-waist"),
    0.55,
  );
  assert.deepEqual(
    evaluateFramingAlignment(tooFarWaist, "half-body-waist", {
      mirrorCamera: false,
    }),
    { isAligned: false, hint: "Move closer" },
  );
  const tooFarChest = scaleAndTranslatePose(
    getFramingSilhouetteKeypoints("half-body-chest"),
    0.45,
  );
  assert.deepEqual(
    evaluateFramingAlignment(tooFarChest, "half-body-chest", {
      mirrorCamera: false,
    }),
    { isAligned: false, hint: "Move closer" },
  );

  // Too close (large span or top/bottom edge clipped) -> "Step back"
  const tooCloseChest = scaleAndTranslatePose(
    getFramingSilhouetteKeypoints("half-body-chest"),
    1.65,
  );
  assert.deepEqual(
    evaluateFramingAlignment(tooCloseChest, "half-body-chest", {
      mirrorCamera: false,
    }),
    { isAligned: false, hint: "Step back" },
  );
  const clippedTop = getFramingSilhouetteKeypoints("full-body");
  clippedTop[0] = [0.02, 0.5, 1];
  assert.deepEqual(
    evaluateFramingAlignment(clippedTop, "full-body", { mirrorCamera: false }),
    { isAligned: false, hint: "Step back" },
  );

  // Edge clipped horizontally (even when too far) -> "Center in outline" beats "Move closer"
  const clippedWristWhileFar = scaleAndTranslatePose(full, 0.5, 0.4, 0);
  clippedWristWhileFar[9] = [0.5, 0.98, 1];
  assert.deepEqual(
    evaluateFramingAlignment(clippedWristWhileFar, "full-body", {
      mirrorCamera: false,
    }),
    { isAligned: false, hint: "Center in outline" },
  );

  // Scale beats centering when unclipped: too far AND off-center -> "Move closer"
  const tooFarAndOffCenter = scaleAndTranslatePose(full, 0.5, 0.2, 0);
  assert.deepEqual(
    evaluateFramingAlignment(tooFarAndOffCenter, "full-body", {
      mirrorCamera: false,
    }),
    { isAligned: false, hint: "Move closer" },
  );

  // Unclipped and properly scaled, but shifted past horizontal corridor -> "Center in outline"
  const offCenterOnly = scaleAndTranslatePose(full, 1, -0.18, 0);
  assert.deepEqual(
    evaluateFramingAlignment(offCenterOnly, "full-body", {
      mirrorCamera: false,
    }),
    { isAligned: false, hint: "Center in outline" },
  );
});

test("stepFramingLockIn accumulates ~700ms continuous alignment and resets immediately on misalignment", () => {
  assert.equal(FRAMING_LOCK_IN_MS, 700);
  let state = INITIAL_FRAMING_LOCK_IN_STATE;
  assert.deepEqual(state, {
    alignedSinceMs: null,
    progress: 0,
    isComplete: false,
  });

  // First aligned tick starts lock-in at 0
  state = stepFramingLockIn(state, true, 1000);
  assert.deepEqual(state, {
    alignedSinceMs: 1000,
    progress: 0,
    isComplete: false,
  });

  // Mid-hold at +350ms -> progress 0.5
  state = stepFramingLockIn(state, true, 1350);
  assert.equal(state.alignedSinceMs, 1000);
  assert.equal(state.progress, 0.5);
  assert.equal(state.isComplete, false);

  // Misalignment immediately resets progress to 0
  state = stepFramingLockIn(state, false, 1500);
  assert.deepEqual(state, INITIAL_FRAMING_LOCK_IN_STATE);

  // Re-aligning restarts a fresh ~700ms lock-in and completes at +700ms
  state = stepFramingLockIn(state, true, 2000);
  assert.equal(state.progress, 0);
  state = stepFramingLockIn(state, true, 2700);
  assert.deepEqual(state, {
    alignedSinceMs: 2000,
    progress: 1,
    isComplete: true,
  });
});
