import assert from "node:assert/strict";
import test from "node:test";
import type { VideoKeyPose } from "@/lib/choreography";
import type { Keypoints } from "@/stores/useMoveNetStore";
import {
  type BodyFramingProfile,
  classifyFramingProfile,
  getFramingSilhouetteKeypoints,
  projectFramingSilhouette,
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
