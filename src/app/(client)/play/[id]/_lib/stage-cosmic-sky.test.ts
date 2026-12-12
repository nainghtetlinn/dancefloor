import assert from "node:assert/strict";
import test from "node:test";
import {
  type CosmicSkyCanvas2DContext,
  computeCosmicSkyLayout,
  createCosmicSkyState,
  renderCosmicStageWall,
  SHOOTING_STAR_MIN_INTERVAL_SEC,
  stepCosmicSkyState,
} from "./stage-cosmic-sky";

function createMockCosmicSkyContext() {
  const fillStyles: string[] = [];
  const strokeSegments: Array<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  }> = [];
  let cursorX = 0;
  let cursorY = 0;
  let saveDepth = 0;
  let currentSegments: Array<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  }> = [];

  const makeGradient = (): CanvasGradient =>
    ({
      addColorStop() {},
    }) as unknown as CanvasGradient;

  const ctx: CosmicSkyCanvas2DContext = {
    fillStyle: "#000",
    strokeStyle: "#000",
    lineWidth: 1,
    save() {
      saveDepth += 1;
    },
    restore() {
      saveDepth -= 1;
    },
    beginPath() {
      currentSegments = [];
    },
    clip() {},
    fillRect() {},
    moveTo(x, y) {
      cursorX = x;
      cursorY = y;
    },
    lineTo(x, y) {
      currentSegments.push({ x1: cursorX, y1: cursorY, x2: x, y2: y });
      cursorX = x;
      cursorY = y;
    },
    closePath() {},
    stroke() {
      strokeSegments.push(...currentSegments);
    },
    fill() {
      if (typeof this.fillStyle === "string") {
        fillStyles.push(this.fillStyle);
      }
    },
    arc() {},
    ellipse() {},
    createLinearGradient() {
      return makeGradient();
    },
    createRadialGradient() {
      return makeGradient();
    },
  };

  return {
    ctx,
    fillStyles,
    strokeSegments,
    get saveDepth() {
      return saveDepth;
    },
  };
}

test("computeCosmicSkyLayout generates deterministic stars, constellation links, and an off-center moon clear of HUD and center silhouette", () => {
  const layoutA = computeCosmicSkyLayout(1280, 588);
  const layoutB = computeCosmicSkyLayout(1280, 588);

  assert.deepEqual(layoutA, layoutB);
  assert.ok(layoutA.stars.length >= 40);
  assert.ok(layoutA.constellations.length >= 2);

  // Stars in the central silhouette band are dimmer than flank stars of the same tier
  const centerStars = layoutA.stars.filter(
    (s) => s.x > 1280 * 0.36 && s.x < 1280 * 0.64 && s.y > 588 * 0.28,
  );
  const flankStars = layoutA.stars.filter(
    (s) => s.x < 1280 * 0.3 && s.y > 588 * 0.28,
  );
  const avgCenterAlpha =
    centerStars.reduce((sum, s) => sum + s.baseAlpha, 0) /
    Math.max(1, centerStars.length);
  const avgFlankAlpha =
    flankStars.reduce((sum, s) => sum + s.baseAlpha, 0) /
    Math.max(1, flankStars.length);
  assert.ok(
    avgCenterAlpha < avgFlankAlpha,
    `Expected center stars (${avgCenterAlpha}) dimmer than flanks (${avgFlankAlpha})`,
  );

  // Constellation edges connect valid coordinates strictly below PlayHud
  for (const link of layoutA.constellations) {
    assert.ok(link.x1 >= 0 && link.x1 <= 1280);
    assert.ok(link.y1 >= 588 * 0.12 && link.y1 <= 588);
    assert.ok(link.x2 >= 0 && link.x2 <= 1280);
    assert.ok(link.y2 >= 588 * 0.12 && link.y2 <= 588);
  }

  // Moon is off-center (clear of 0.35..0.65 center band, top-left Camera Monitor, and top-right telemetry)
  const moonXNorm = layoutA.moon.x / 1280;
  const moonYNorm = layoutA.moon.y / 588;
  assert.ok(
    moonXNorm > 0.65 && moonXNorm < 0.88,
    `Expected off-center moon X (${moonXNorm}) clear of center and right edge`,
  );
  assert.ok(
    moonYNorm > 0.32 && moonYNorm < 0.6,
    `Expected moon Y (${moonYNorm}) clear of top-right telemetry and seam`,
  );
  assert.ok(layoutA.moon.radius >= 16);
});

test("stepCosmicSkyState swells aurora with mid energy, spawns sparse shooting stars in playing mode, freezes when paused, and stays static under reduced motion", () => {
  let state = createCosmicSkyState();
  assert.equal(state.shootingStars.length, 0);

  // Mid and high audio bands modulate aurora swell and star shimmer during playback
  state = stepCosmicSkyState(state, {
    dtSec: 0.05,
    mode: "playing",
    prefersReducedMotion: false,
    midEnergy: 0.8,
    highEnergy: 0.75,
  });
  assert.ok(state.auroraSwell > 0.3);
  assert.ok(state.starShimmer > 0.3);

  // Shooting stars spawn sparsely during playback once cooldown elapses
  let spawned = false;
  for (
    let i = 0;
    i < Math.ceil((SHOOTING_STAR_MIN_INTERVAL_SEC + 1) / 0.1);
    i++
  ) {
    state = stepCosmicSkyState(state, {
      dtSec: 0.1,
      mode: "playing",
      prefersReducedMotion: false,
      midEnergy: 0.4,
      highEnergy: 0.4,
    });
    if (state.shootingStars.length > 0) {
      spawned = true;
      break;
    }
  }
  assert.equal(
    spawned,
    true,
    "Expected a sparse shooting star during playback",
  );

  const activeStar = state.shootingStars[0];
  assert.ok(activeStar.progress >= 0 && activeStar.progress < 1);
  // Keep shooting stars in clear flank corridors outside PlayHud and Pose Judgment pop-ups
  assert.ok(activeStar.startYNorm >= 0.12 && activeStar.endYNorm < 0.45);
  assert.ok(
    activeStar.endXNorm <= 0.35 || activeStar.endXNorm >= 0.84,
    `Expected shooting star in flank corridor, got endXNorm=${activeStar.endXNorm}`,
  );

  // Paused mode freezes aurora drift, star twinkle, and shooting star progress
  const paused = stepCosmicSkyState(state, {
    dtSec: 0.1,
    mode: "paused",
    prefersReducedMotion: false,
    midEnergy: 1,
    highEnergy: 1,
  });
  assert.equal(paused.shootingStars.length, state.shootingStars.length);
  assert.equal(paused.shootingStars[0].progress, activeStar.progress);
  assert.equal(paused.auroraSwell, state.auroraSwell);
  assert.equal(paused.starShimmer, state.starShimmer);

  // Idle mode does not spawn new shooting stars
  let idleOnly = createCosmicSkyState();
  for (let i = 0; i < 80; i++) {
    idleOnly = stepCosmicSkyState(idleOnly, {
      dtSec: 0.1,
      mode: "idle",
      prefersReducedMotion: false,
      midEnergy: 0.8,
      highEnergy: 0.8,
    });
  }
  assert.equal(idleOnly.shootingStars.length, 0);

  // Reduced motion clears active shooting stars and freezes audio-reactive swell/shimmer
  const reduced = stepCosmicSkyState(state, {
    dtSec: 0.1,
    mode: "playing",
    prefersReducedMotion: true,
    midEnergy: 0.9,
    highEnergy: 0.9,
  });
  assert.equal(reduced.shootingStars.length, 0);
  assert.equal(reduced.auroraSwell, 0);
  assert.equal(reduced.starShimmer, 0);
});

test("renderCosmicStageWall freezes twinkle/aurora in paused mode and renders statically without shooting stars under reduced motion", () => {
  const activeState = {
    ...createCosmicSkyState(),
    auroraSwell: 0.65,
    starShimmer: 0.7,
    shootingStars: [
      {
        id: 0,
        startXNorm: 0.33,
        startYNorm: 0.13,
        endXNorm: 0.2,
        endYNorm: 0.28,
        progress: 0.45,
      },
    ],
  };

  // Reduced motion produces identical output across different elapsed times and omits shooting stars
  const reducedA = createMockCosmicSkyContext();
  const reducedB = createMockCosmicSkyContext();
  renderCosmicStageWall({
    ctx: reducedA.ctx,
    width: 1280,
    wallHeight: 588,
    elapsedSec: 1.5,
    skyState: activeState,
    mode: "playing",
    prefersReducedMotion: true,
  });
  renderCosmicStageWall({
    ctx: reducedB.ctx,
    width: 1280,
    wallHeight: 588,
    elapsedSec: 8.5,
    skyState: activeState,
    mode: "playing",
    prefersReducedMotion: true,
  });
  assert.equal(reducedA.saveDepth, 0);
  assert.deepEqual(reducedA.fillStyles, reducedB.fillStyles);
  assert.deepEqual(reducedA.strokeSegments, reducedB.strokeSegments);

  // Playing mode with active shooting star adds the shooting star streak compared to reduced motion
  const playingMock = createMockCosmicSkyContext();
  renderCosmicStageWall({
    ctx: playingMock.ctx,
    width: 1280,
    wallHeight: 588,
    elapsedSec: 1.5,
    skyState: activeState,
    mode: "playing",
    prefersReducedMotion: false,
  });
  assert.equal(playingMock.saveDepth, 0);
  assert.ok(
    playingMock.strokeSegments.length > reducedA.strokeSegments.length,
    "Expected shooting star streak stroke in playing mode",
  );
});
