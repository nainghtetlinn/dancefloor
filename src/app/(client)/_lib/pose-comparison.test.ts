import assert from "node:assert/strict";
import test from "node:test";
import {
  getMirroredKeypointIndex,
  mirrorKeypoints,
} from "@/lib/skeleton-topology";
import type { Keypoints } from "@/stores/useMoveNetStore";
import {
  comparePoses,
  resolveVideoAspectRatio,
  scoreToPoseJudgment,
} from "./pose-comparison";

/**
 * Generates an upright canonical 17-keypoint pose in `[y, x, score]` screen coordinates.
 * Defaults to a symmetric Y-pose (both arms raised overhead).
 */
function makeFullPose(
  overrides: Record<number, [number, number, number]> = {},
): Keypoints {
  const base: Keypoints = [
    [0.18, 0.5, 1], // 0: Nose
    [0.16, 0.48, 1], // 1: Left Eye
    [0.16, 0.52, 1], // 2: Right Eye
    [0.18, 0.46, 1], // 3: Left Ear
    [0.18, 0.54, 1], // 4: Right Ear
    [0.28, 0.42, 1], // 5: Left Shoulder
    [0.28, 0.58, 1], // 6: Right Shoulder
    [0.18, 0.34, 1], // 7: Left Elbow (raised)
    [0.18, 0.66, 1], // 8: Right Elbow (raised)
    [0.08, 0.28, 1], // 9: Left Wrist (raised)
    [0.08, 0.72, 1], // 10: Right Wrist (raised)
    [0.52, 0.44, 1], // 11: Left Hip
    [0.52, 0.56, 1], // 12: Right Hip
    [0.7, 0.43, 1], // 13: Left Knee
    [0.7, 0.57, 1], // 14: Right Knee
    [0.88, 0.42, 1], // 15: Left Ankle
    [0.88, 0.58, 1], // 16: Right Ankle
  ];
  for (const [index, kp] of Object.entries(overrides)) {
    base[Number(index)] = kp;
  }
  return base;
}

function transformPose(
  keypoints: Keypoints,
  options: {
    scale: number;
    offsetX: number;
    offsetY: number;
    mirror?: boolean;
  },
): Keypoints {
  const { scale, offsetX, offsetY, mirror = false } = options;
  return keypoints.map((_, index) => {
    const srcIdx = mirror ? getMirroredKeypointIndex(index) : index;
    const [y, x, score] = keypoints[srcIdx] ?? keypoints[index];
    const scaledY = 0.5 + (y - 0.5) * scale + offsetY;
    const scaledX = 0.5 + (x - 0.5) * scale + offsetX;
    return [scaledY, mirror ? 1 - scaledX : scaledX, score];
  });
}

/**
 * Projects a pose defined in isotropic 1:1 coordinates into `[0, 1]`
 * frame-normalized coordinates for a given video `aspectRatio` (`width / height`).
 */
function projectIsoPoseToFrame(
  isoKeypoints: Keypoints,
  aspectRatio: number,
  options: {
    scale?: number;
    offsetX?: number;
    offsetY?: number;
    mirror?: boolean;
  } = {},
): Keypoints {
  const { scale = 1, offsetX = 0, offsetY = 0, mirror = false } = options;
  return isoKeypoints.map((_, index) => {
    const srcIdx = mirror ? getMirroredKeypointIndex(index) : index;
    const [y, x, score] = isoKeypoints[srcIdx] ?? isoKeypoints[index];
    const isoY = 0.5 + (y - 0.5) * scale + offsetY;
    const isoX = (x - 0.5) * scale;
    const frameX = 0.5 + isoX / aspectRatio + offsetX;
    return [isoY, mirror ? 1 - frameX : frameX, score];
  });
}

test("scoreToPoseJudgment maps Pose Scores to exact judgment tiers and boundaries", () => {
  assert.equal(scoreToPoseJudgment(100), "Perfect!");
  assert.equal(scoreToPoseJudgment(86), "Perfect!");
  assert.equal(scoreToPoseJudgment(85), "Nice!");
  assert.equal(scoreToPoseJudgment(76), "Nice!");
  assert.equal(scoreToPoseJudgment(75), "Good!");
  assert.equal(scoreToPoseJudgment(66), "Good!");
  assert.equal(scoreToPoseJudgment(65), "Okay!");
  assert.equal(scoreToPoseJudgment(36), "Okay!");
  assert.equal(scoreToPoseJudgment(35), "Miss!");
  assert.equal(scoreToPoseJudgment(0), "Miss!");
  assert.equal(scoreToPoseJudgment(-10), "Miss!");
  assert.equal(scoreToPoseJudgment(120), "Perfect!");
});

test("resolveVideoAspectRatio returns width/height for valid dimensions and undefined otherwise", () => {
  assert.equal(resolveVideoAspectRatio(1080, 1920), 9 / 16);
  assert.equal(resolveVideoAspectRatio(640, 480), 4 / 3);
  assert.equal(resolveVideoAspectRatio(0, 480), undefined);
  assert.equal(resolveVideoAspectRatio(640, 0), undefined);
  assert.equal(resolveVideoAspectRatio(-640, 480), undefined);
  assert.equal(resolveVideoAspectRatio(Number.NaN, 480), undefined);
});

test("comparePoses handles null or undetected poses and clamps output to integer [0, 100]", () => {
  const target = makeFullPose();

  assert.equal(comparePoses(null, target, { mirrorCamera: true }), 0);

  const lowConfidencePlayer = makeFullPose().map(([y, x]) => [
    y,
    x,
    0.1,
  ]) as Keypoints;
  assert.equal(
    comparePoses(lowConfidencePlayer, target, { mirrorCamera: true }),
    0,
  );

  const exactPlayer = transformPose(target, {
    scale: 1,
    offsetX: 0,
    offsetY: 0,
    mirror: true,
  });
  const score = comparePoses(exactPlayer, target, { mirrorCamera: true });
  assert.equal(score, 100);
  assert.ok(Number.isInteger(score));
});

test("comparePoses normalizes adult Track pose vs scaled and translated child Player pose", () => {
  const adultTarget = makeFullPose();

  // Child is 0.5x scale, shifted down and to the left in raw camera coordinates
  const childPlayer = transformPose(adultTarget, {
    scale: 0.5,
    offsetX: -0.18,
    offsetY: 0.2,
    mirror: true,
  });

  const exactChildScore = comparePoses(childPlayer, adultTarget, {
    mirrorCamera: true,
  });
  assert.equal(exactChildScore, 100);

  // Realistic child proportion difference (slightly shorter forearms/shins) still scores Perfect!
  const proportionalChild = transformPose(
    makeFullPose({
      9: [0.11, 0.3, 0.9],
      10: [0.11, 0.7, 0.9],
      15: [0.83, 0.42, 0.9],
      16: [0.83, 0.58, 0.9],
    }),
    { scale: 0.55, offsetX: 0.14, offsetY: 0.16, mirror: true },
  );
  const propScore = comparePoses(proportionalChild, adultTarget, {
    mirrorCamera: true,
  });
  assert.ok(
    propScore > 85 && propScore <= 100,
    `Expected > 85 for proportional child pose, got ${propScore}`,
  );
});

test("comparePoses matches identical poses across mismatched 9:16 Track and 4:3 or 16:9 webcam aspect ratios", () => {
  // Asymmetric T/diagonal pose in isotropic space where horizontal reach is sensitive to aspect ratio
  const isoHalfBodyPose = makeFullPose({
    7: [0.28, 0.3, 1],
    9: [0.28, 0.18, 1], // Left arm extended horizontally
    8: [0.18, 0.66, 1],
    10: [0.1, 0.74, 1], // Right arm raised diagonally
    13: [0, 0, 0],
    14: [0, 0, 0],
    15: [0, 0, 0],
    16: [0, 0, 0],
  });

  const tiktokTrackAspect = 9 / 16;
  const webcam43Aspect = 4 / 3;
  const webcam169Aspect = 16 / 9;

  const target916 = projectIsoPoseToFrame(isoHalfBodyPose, tiktokTrackAspect, {
    scale: 0.85,
  });
  const player43 = projectIsoPoseToFrame(isoHalfBodyPose, webcam43Aspect, {
    scale: 0.72,
    offsetX: -0.06,
    offsetY: 0.05,
    mirror: true,
  });
  const player169 = projectIsoPoseToFrame(isoHalfBodyPose, webcam169Aspect, {
    scale: 0.75,
    offsetX: 0.08,
    offsetY: -0.04,
    mirror: true,
  });

  // Without aspect ratio correction, mismatched 9:16 vs 4:3/16:9 loses significant score
  const uncorrected43 = comparePoses(player43, target916, {
    mirrorCamera: true,
  });
  const uncorrected169 = comparePoses(player169, target916, {
    mirrorCamera: true,
  });
  assert.ok(
    uncorrected43 < 85,
    `Expected uncorrected 9:16 vs 4:3 score < 85, got ${uncorrected43}`,
  );
  assert.ok(
    uncorrected169 < 80,
    `Expected uncorrected 9:16 vs 16:9 score < 80, got ${uncorrected169}`,
  );

  // With aspect ratio correction, identical poses score 100 (Perfect!) across aspect ratios
  assert.equal(
    comparePoses(player43, target916, {
      mirrorCamera: true,
      playerAspectRatio: webcam43Aspect,
      targetAspectRatio: tiktokTrackAspect,
    }),
    100,
  );
  assert.equal(
    comparePoses(player169, target916, {
      mirrorCamera: true,
      playerAspectRatio: webcam169Aspect,
      targetAspectRatio: tiktokTrackAspect,
    }),
    100,
  );

  // Chest-up half-body (no hips, shoulder-width fallback) also scores 100 across 9:16 vs 4:3
  const isoChestUpPose = makeFullPose({
    7: [0.28, 0.3, 1],
    9: [0.28, 0.18, 1],
    11: [0, 0, 0],
    12: [0, 0, 0],
    13: [0, 0, 0],
    14: [0, 0, 0],
    15: [0, 0, 0],
    16: [0, 0, 0],
  });
  const chestTarget916 = projectIsoPoseToFrame(
    isoChestUpPose,
    tiktokTrackAspect,
    { scale: 0.85 },
  );
  const chestPlayer43 = projectIsoPoseToFrame(isoChestUpPose, webcam43Aspect, {
    scale: 0.7,
    mirror: true,
  });
  assert.equal(
    comparePoses(chestPlayer43, chestTarget916, {
      mirrorCamera: true,
      playerAspectRatio: webcam43Aspect,
      targetAspectRatio: tiktokTrackAspect,
    }),
    100,
  );

  // Invalid aspect ratios safely fall back to 1 (matching omitted behavior)
  assert.equal(
    comparePoses(player43, target916, {
      mirrorCamera: true,
      playerAspectRatio: 0,
      targetAspectRatio: Number.NaN,
    }),
    uncorrected43,
  );
});

test("comparePoses aligns horizontal coordinates according to mirrorCamera", () => {
  // Asymmetric pose: left arm raised overhead, right arm down by side
  const asymmetricTarget = makeFullPose({
    7: [0.16, 0.34, 1],
    9: [0.06, 0.3, 1],
    8: [0.42, 0.62, 1],
    10: [0.56, 0.64, 1],
  });

  // Player captured with mirrored camera expects mirrorCamera: true
  const mirroredPlayer = transformPose(asymmetricTarget, {
    scale: 0.8,
    offsetX: 0.05,
    offsetY: 0.05,
    mirror: true,
  });

  const alignedScore = comparePoses(mirroredPlayer, asymmetricTarget, {
    mirrorCamera: true,
  });
  const unalignedScore = comparePoses(mirroredPlayer, asymmetricTarget, {
    mirrorCamera: false,
  });

  assert.equal(alignedScore, 100);
  assert.ok(
    unalignedScore < 70,
    `Expected unaligned mirrored pose to score < 70, got ${unalignedScore}`,
  );

  // Unmirrored Player expects mirrorCamera: false
  const unmirroredPlayer = transformPose(asymmetricTarget, {
    scale: 0.8,
    offsetX: -0.05,
    offsetY: 0.05,
    mirror: false,
  });
  assert.equal(
    comparePoses(unmirroredPlayer, asymmetricTarget, { mirrorCamera: false }),
    100,
  );

  // Visually identical pose captured with mirrorCamera=true matches unmirrored live mirrorCamera=false
  const mirroredTarget = mirrorKeypoints(asymmetricTarget);
  assert.equal(
    comparePoses(asymmetricTarget, mirroredTarget, { mirrorCamera: true }),
    100,
  );
  assert.equal(
    comparePoses(mirroredTarget, mirroredTarget, { mirrorCamera: false }),
    100,
  );
});

test("comparePoses excludes missing recorded keypoints from scoring and anchor fallback", () => {
  // Upper-body-only recorded Key Pose: hips (11, 12) and legs (13..16) are absent (score 0)
  const upperBodyTarget = makeFullPose({
    11: [0, 0, 0],
    12: [0, 0, 0],
    13: [0, 0, 0],
    14: [0, 0, 0],
    15: [0, 0, 0],
    16: [0, 0, 0],
  });

  // Player has wildly different / crouched legs, scaled & translated, matching upper body
  const playerWithDifferentLegs = transformPose(
    makeFullPose({
      11: [0.45, 0.3, 0.9],
      12: [0.45, 0.7, 0.9],
      13: [0.55, 0.2, 0.9],
      14: [0.55, 0.8, 0.9],
      15: [0.65, 0.25, 0.9],
      16: [0.65, 0.75, 0.9],
    }),
    { scale: 0.65, offsetX: -0.1, offsetY: 0.1, mirror: true },
  );

  const upperBodyScore = comparePoses(
    playerWithDifferentLegs,
    upperBodyTarget,
    { mirrorCamera: true },
  );
  assert.equal(upperBodyScore, 100);

  // Even when both hips and shoulders are missing, fallback centroid + visible bbox extent works
  const armAndHeadTarget = makeFullPose({
    5: [0.28, 0.42, 0.1], // below threshold
    6: [0.28, 0.58, 0.1], // below threshold
    11: [0, 0, 0],
    12: [0, 0, 0],
    13: [0, 0, 0],
    14: [0, 0, 0],
    15: [0, 0, 0],
    16: [0, 0, 0],
  });
  const matchingArmPlayer = transformPose(armAndHeadTarget, {
    scale: 0.6,
    offsetX: 0.12,
    offsetY: 0.12,
    mirror: true,
  });
  assert.equal(
    comparePoses(matchingArmPlayer, armAndHeadTarget, { mirrorCamera: true }),
    100,
  );
});

test("comparePoses penalizes missing Player limb keypoints and down-weights facial keypoints 1-4", () => {
  const target = makeFullPose();

  // Player missing only facial keypoints (1-4 eyes/ears) still achieves Perfect!
  const missingFacePlayer = transformPose(
    makeFullPose({
      1: [0, 0, 0.05],
      2: [0, 0, 0.05],
      3: [0, 0, 0.05],
      4: [0, 0, 0.05],
    }),
    { scale: 1, offsetX: 0, offsetY: 0, mirror: true },
  );
  const missingFaceScore = comparePoses(missingFacePlayer, target, {
    mirrorCamera: true,
  });
  assert.ok(
    missingFaceScore > 90,
    `Expected missing facial keypoints 1-4 to keep score > 90, got ${missingFaceScore}`,
  );

  // Player missing all four arm limb joints (7, 8, 9, 10) is penalized significantly more
  const missingArmsPlayer = transformPose(
    makeFullPose({
      7: [0, 0, 0.05],
      8: [0, 0, 0.05],
      9: [0, 0, 0.05],
      10: [0, 0, 0.05],
    }),
    { scale: 1, offsetX: 0, offsetY: 0, mirror: true },
  );
  const missingArmsScore = comparePoses(missingArmsPlayer, target, {
    mirrorCamera: true,
  });
  assert.ok(
    missingArmsScore < 75 && missingArmsScore < missingFaceScore,
    `Expected missing arms (${missingArmsScore}) < 75 and < missing face (${missingFaceScore})`,
  );
});

test("comparePoses differentiates matching poses from mismatched standing/crouched poses", () => {
  const raisedArmsTarget = makeFullPose();

  // Player standing neutral with arms straight down at sides
  const neutralPlayer = transformPose(
    makeFullPose({
      7: [0.41, 0.4, 1],
      8: [0.41, 0.6, 1],
      9: [0.54, 0.39, 1],
      10: [0.54, 0.61, 1],
    }),
    { scale: 1, offsetX: 0, offsetY: 0, mirror: true },
  );
  const neutralScore = comparePoses(neutralPlayer, raisedArmsTarget, {
    mirrorCamera: true,
  });
  assert.ok(
    neutralScore <= 65,
    `Expected neutral arms-down pose vs raised-arms target to score <= 65, got ${neutralScore}`,
  );

  // Player in completely different wide-squat pose with arms crossed downward
  const mismatchedPlayer = transformPose(
    makeFullPose({
      0: [0.42, 0.5, 1],
      5: [0.48, 0.4, 1],
      6: [0.48, 0.6, 1],
      7: [0.58, 0.48, 1],
      8: [0.58, 0.52, 1],
      9: [0.64, 0.56, 1],
      10: [0.64, 0.44, 1],
      11: [0.66, 0.42, 1],
      12: [0.66, 0.58, 1],
      13: [0.74, 0.25, 1],
      14: [0.74, 0.75, 1],
      15: [0.9, 0.22, 1],
      16: [0.9, 0.78, 1],
    }),
    { scale: 1, offsetX: 0, offsetY: 0, mirror: true },
  );
  const mismatchedScore = comparePoses(mismatchedPlayer, raisedArmsTarget, {
    mirrorCamera: true,
  });
  assert.ok(
    mismatchedScore <= 35,
    `Expected completely mismatched pose to score <= 35 (Miss!), got ${mismatchedScore}`,
  );
});

test("comparePoses ignores coincident target keypoints without penalizing an identical pose", () => {
  // Coincident wrist & elbow in target Key Pose (tLen === 0)
  const target = makeFullPose({
    7: [0.18, 0.34, 1],
    9: [0.18, 0.34, 1],
  });
  const identicalPlayer = transformPose(target, {
    scale: 0.7,
    offsetX: 0.05,
    offsetY: -0.05,
    mirror: true,
  });

  assert.equal(
    comparePoses(identicalPlayer, target, { mirrorCamera: true }),
    100,
  );
});
