import assert from "node:assert/strict";
import test from "node:test";
import {
  computeRoomGeometry,
  createStageRoomRenderer,
  createStageRoomState,
  projectFloorGrid,
  renderStageRoomFrame,
  resolveCanvasViewportSize,
  type StageRoomCanvas2DContext,
  stepStageRoomState,
} from "./stage-room-scene";

test("resolveCanvasViewportSize clamps devicePixelRatio and computes integer backing dimensions", () => {
  assert.deepEqual(resolveCanvasViewportSize(1280, 720, 1), {
    width: 1280,
    height: 720,
    dpr: 1,
    pixelWidth: 1280,
    pixelHeight: 720,
  });

  // High-DPI screens clamp at 2x to keep 2D canvas fill rate fast
  assert.deepEqual(resolveCanvasViewportSize(1000, 800, 3), {
    width: 1000,
    height: 800,
    dpr: 2,
    pixelWidth: 2000,
    pixelHeight: 1600,
  });

  // Fractional DPR rounds backing dimensions cleanly
  assert.deepEqual(resolveCanvasViewportSize(375, 667, 1.5), {
    width: 375,
    height: 667,
    dpr: 1.5,
    pixelWidth: 563,
    pixelHeight: 1001,
  });

  // Sub-1x or invalid DPR defaults safely to 1
  assert.deepEqual(resolveCanvasViewportSize(800, 600, 0.5), {
    width: 800,
    height: 600,
    dpr: 1,
    pixelWidth: 800,
    pixelHeight: 600,
  });
  assert.deepEqual(resolveCanvasViewportSize(800, 600, Number.NaN), {
    width: 800,
    height: 600,
    dpr: 1,
    pixelWidth: 800,
    pixelHeight: 600,
  });

  // Non-positive viewport dimensions return zero backing dimensions
  assert.deepEqual(resolveCanvasViewportSize(0, 600, 2), {
    width: 0,
    height: 0,
    dpr: 2,
    pixelWidth: 0,
    pixelHeight: 0,
  });
});

test("computeRoomGeometry places the wall-floor seam at 72-75% viewport height with centered vanishing point above the seam", () => {
  const geom = computeRoomGeometry(1280, 800);

  assert.equal(geom.width, 1280);
  assert.equal(geom.height, 800);
  assert.ok(
    geom.seamY >= 800 * 0.72 && geom.seamY <= 800 * 0.75,
    `Expected seamY (${geom.seamY}) within 72-75% of 800`,
  );
  assert.equal(geom.wallHeight, geom.seamY);
  assert.equal(geom.floorHeight, 800 - geom.seamY);
  assert.equal(geom.vanishingX, 640);
  assert.ok(geom.vanishingY < geom.seamY);
  assert.ok(geom.vanishingY > 0);
  assert.ok(geom.cueFadeTopY > geom.seamY && geom.cueFadeTopY < 800);
});

test("projectFloorGrid anchors perspective lines to the rear seam and covers the full floor width without side walls", () => {
  const geom = computeRoomGeometry(1280, 800);
  const grid = projectFloorGrid(geom);

  assert.ok(grid.depthLines.length >= 6);
  for (let i = 0; i < grid.depthLines.length; i++) {
    const line = grid.depthLines[i];
    assert.ok(line.y > geom.seamY && line.y < geom.height);
    assert.ok(line.alpha > 0 && line.alpha <= 1);
    if (i > 0) {
      assert.ok(line.y > grid.depthLines[i - 1].y);
    }
    if (i > 1) {
      const prevGap = grid.depthLines[i - 1].y - grid.depthLines[i - 2].y;
      const currGap = line.y - grid.depthLines[i - 1].y;
      assert.ok(
        currGap > prevGap,
        `Expected perspective spacing to grow toward foreground (${currGap} > ${prevGap})`,
      );
    }
  }

  assert.ok(grid.radialLines.length >= 9);
  const seamRatioDenom = geom.seamY - geom.vanishingY;
  const bottomRatioDenom = geom.height - geom.vanishingY;
  for (const ray of grid.radialLines) {
    assert.equal(ray.y1, geom.seamY);
    assert.equal(ray.y2, geom.height);
    const seamSlope = (ray.x1 - geom.vanishingX) / seamRatioDenom;
    const bottomSlope = (ray.x2 - geom.vanishingX) / bottomRatioDenom;
    assert.ok(
      Math.abs(seamSlope - bottomSlope) < 1e-9,
      `Radial line does not converge to vanishing point: ${seamSlope} vs ${bottomSlope}`,
    );
  }

  // Outermost rays cover the full viewport width along the rear corner seam
  assert.ok(grid.radialLines[0].x1 <= 0);
  assert.ok(grid.radialLines[grid.radialLines.length - 1].x1 >= geom.width);

  // Zero-sized geometry produces an empty grid safely
  const emptyGrid = projectFloorGrid(computeRoomGeometry(0, 0));
  assert.deepEqual(emptyGrid, { depthLines: [], radialLines: [] });
});

test("stepStageRoomState advances idle/playing ambiance, dims and freezes paused, and renders static reduced-motion frames", () => {
  const initialIdle = createStageRoomState({
    mode: "idle",
    prefersReducedMotion: false,
  });
  assert.equal(initialIdle.mode, "idle");
  assert.equal(initialIdle.elapsedSec, 0);

  // Idle advances elapsed time (clamping huge frame gaps) and breathes gently
  const afterIdle = stepStageRoomState(initialIdle, {
    dtSec: 0.05,
    mode: "idle",
    prefersReducedMotion: false,
  });
  assert.equal(afterIdle.isAnimating, true);
  assert.ok(afterIdle.elapsedSec > 0 && afterIdle.elapsedSec <= 0.05);

  const clampedJump = stepStageRoomState(afterIdle, {
    dtSec: 5,
    mode: "idle",
    prefersReducedMotion: false,
  });
  assert.ok(clampedJump.elapsedSec - afterIdle.elapsedSec <= 0.1 + 1e-9);

  // Playing mode elevates stage intensity above paused and advances time
  const playingState = stepStageRoomState(afterIdle, {
    dtSec: 0.05,
    mode: "playing",
    prefersReducedMotion: false,
  });
  assert.equal(playingState.mode, "playing");
  assert.equal(playingState.isAnimating, true);
  assert.ok(playingState.elapsedSec > afterIdle.elapsedSec);

  // Paused freezes elapsed time and dims seam/lighting/grid below playing
  const pausedState = stepStageRoomState(playingState, {
    dtSec: 0.05,
    mode: "paused",
    prefersReducedMotion: false,
  });
  assert.equal(pausedState.mode, "paused");
  assert.equal(pausedState.isAnimating, false);
  assert.equal(pausedState.elapsedSec, playingState.elapsedSec);
  assert.ok(pausedState.seamGlow < playingState.seamGlow);
  assert.ok(pausedState.lightingOpacity < playingState.lightingOpacity);
  assert.ok(pausedState.gridOpacity < playingState.gridOpacity);

  // Reduced motion freezes animation time across consecutive steps for a crisp static frame
  const reducedInitial = createStageRoomState({
    mode: "playing",
    prefersReducedMotion: true,
  });
  const reducedNext = stepStageRoomState(reducedInitial, {
    dtSec: 0.05,
    mode: "playing",
    prefersReducedMotion: true,
  });
  assert.equal(reducedNext.isAnimating, false);
  assert.equal(reducedNext.elapsedSec, reducedInitial.elapsedSec);
  assert.equal(reducedNext.seamGlow, reducedInitial.seamGlow);
  assert.equal(reducedNext.lightingOpacity, reducedInitial.lightingOpacity);
  assert.equal(reducedNext.gridOpacity, reducedInitial.gridOpacity);
});

interface RecordedStrokeSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

function createMockCanvas2DContext() {
  const fillRects: Array<{ x: number; y: number; w: number; h: number }> = [];
  const clipRects: Array<{ x: number; y: number; w: number; h: number }> = [];
  const strokeSegments: RecordedStrokeSegment[] = [];
  const ellipses: Array<{
    x: number;
    y: number;
    rx: number;
    ry: number;
  }> = [];
  const arcs: Array<{ x: number; y: number; radius: number }> = [];
  const fillCalls: number[] = [];
  const gradients: Array<{
    type: "linear" | "radial";
    y0: number;
    stops: Array<[number, string]>;
  }> = [];

  let saveDepth = 0;
  let maxSaveDepth = 0;
  let currentPathRects: Array<{ x: number; y: number; w: number; h: number }> =
    [];
  let currentSegments: RecordedStrokeSegment[] = [];
  let cursorX = 0;
  let cursorY = 0;

  const makeGradient = (
    type: "linear" | "radial",
    y0: number,
  ): CanvasGradient => {
    const entry = { type, y0, stops: [] as Array<[number, string]> };
    gradients.push(entry);
    return {
      addColorStop(offset: number, color: string) {
        entry.stops.push([offset, color]);
      },
    } as CanvasGradient;
  };

  const ctx: StageRoomCanvas2DContext = {
    fillStyle: "#000",
    strokeStyle: "#000",
    lineWidth: 1,
    save() {
      saveDepth += 1;
      if (saveDepth > maxSaveDepth) maxSaveDepth = saveDepth;
    },
    restore() {
      saveDepth -= 1;
    },
    beginPath() {
      currentPathRects = [];
      currentSegments = [];
    },
    rect(x, y, w, h) {
      currentPathRects.push({ x, y, w, h });
    },
    clip() {
      clipRects.push(...currentPathRects);
    },
    fillRect(x, y, w, h) {
      fillRects.push({ x, y, w, h });
    },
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
      fillCalls.push(1);
    },
    arc(x, y, radius) {
      arcs.push({ x, y, radius });
    },
    ellipse(x, y, rx, ry) {
      ellipses.push({ x, y, rx, ry });
    },
    createLinearGradient(_x0, y0) {
      return makeGradient("linear", y0);
    },
    createRadialGradient(_x0, y0) {
      return makeGradient("radial", y0);
    },
  };

  return {
    ctx,
    get saveDepth() {
      return saveDepth;
    },
    fillRects,
    clipRects,
    strokeSegments,
    ellipses,
    arcs,
    get fillCallCount() {
      return fillCalls.length;
    },
    gradients,
  };
}

test("renderStageRoomFrame draws open two-plane room, glowing seam, clipped floor grid, and Cue Lane fade with no side walls or ceiling", () => {
  const geom = computeRoomGeometry(1280, 800);
  const grid = projectFloorGrid(geom);
  const state = createStageRoomState({
    mode: "playing",
    prefersReducedMotion: false,
  });
  const mock = createMockCanvas2DContext();

  renderStageRoomFrame(mock.ctx, state, geom);

  // Canvas state stack is balanced
  assert.equal(mock.saveDepth, 0);

  // Clips floor rendering strictly to the Stage Floor plane below seamY
  assert.ok(
    mock.clipRects.some(
      (r) =>
        r.x === 0 &&
        r.y === geom.seamY &&
        r.w === geom.width &&
        r.h === geom.floorHeight,
    ),
  );

  // Draws full-width glowing corner seam at y = seamY
  const seamStrokes = mock.strokeSegments.filter(
    (s) =>
      s.y1 === geom.seamY &&
      s.y2 === geom.seamY &&
      s.x1 === 0 &&
      s.x2 === geom.width,
  );
  assert.ok(seamStrokes.length >= 1, "Expected glowing wall-floor seam stroke");

  // Draws all projected floor depth and radial lines
  assert.ok(
    mock.strokeSegments.length >=
      grid.depthLines.length + grid.radialLines.length + 1,
  );

  // Open room invariant: no ceiling edge line at y = 0 and no vertical side-wall corner seams
  const ceilingLine = mock.strokeSegments.find((s) => s.y1 === 0 && s.y2 === 0);
  assert.equal(ceilingLine, undefined);
  const sideWallSeam = mock.strokeSegments.find(
    (s) =>
      s.x1 === s.x2 &&
      (s.x1 === 0 || s.x1 === geom.width) &&
      s.y1 <= geom.seamY &&
      s.y2 >= 0,
  );
  assert.equal(sideWallSeam, undefined);

  // Includes dark Cue Lane fade region near bottom of Stage Floor
  assert.ok(
    mock.fillRects.some(
      (r) =>
        r.y >= geom.seamY && r.y + r.h === geom.height && r.w === geom.width,
    ),
  );

  // Zero-size viewport returns cleanly without drawing
  const emptyMock = createMockCanvas2DContext();
  renderStageRoomFrame(emptyMock.ctx, state, computeRoomGeometry(0, 0));
  assert.equal(emptyMock.fillRects.length, 0);
  assert.equal(emptyMock.strokeSegments.length, 0);
});

test("Stage Floor grid lights up stacked perspective equalizer cells per spectrum column, emits no shockwave rings, freezes when paused, and stays calm at start or under reduced motion", () => {
  const geom = computeRoomGeometry(1280, 800);
  let state = createStageRoomState({
    mode: "idle",
    prefersReducedMotion: false,
  });

  // Idle / start of video renders clean grid with zero spectrum cells and zero floor wave rings
  const idleMock = createMockCanvas2DContext();
  renderStageRoomFrame(idleMock.ctx, state, geom);
  const idleFloorFills = idleMock.fillCallCount;
  assert.equal(
    idleMock.ellipses.filter((e) => e.y > geom.seamY).length,
    0,
    "Expected no floor shockwave rings",
  );

  const baseGridOpacity = state.gridOpacity;
  const spectrum = [0.9, 0.75, 0.5, 0.2, 0.85, 0.4, 0.1, 0.65];

  // Active playback illuminates stacked perspective grid cells across columns and boosts grid brightness
  state = stepStageRoomState(state, {
    dtSec: 0.016,
    mode: "playing",
    prefersReducedMotion: false,
    audio: {
      bass: 0.85,
      beatPulse: 0.9,
      beatDetected: true,
      beatIntensity: 0.9,
      spectrumColumns: spectrum,
    },
  });
  assert.deepEqual(state.floorSpectrumColumns, spectrum);
  assert.ok(state.gridOpacity > baseGridOpacity);

  const activeMock = createMockCanvas2DContext();
  renderStageRoomFrame(activeMock.ctx, state, geom);
  assert.equal(
    activeMock.ellipses.filter((e) => e.y > geom.seamY).length,
    0,
    "Expected no expanding wave ellipses on the floor",
  );
  assert.ok(
    activeMock.fillCallCount > idleFloorFills + 10,
    `Expected stacked perspective grid cells to be filled (${activeMock.fillCallCount} vs ${idleFloorFills})`,
  );

  // Paused mode freezes spectrum columns in place
  const paused = stepStageRoomState(state, {
    dtSec: 0.1,
    mode: "paused",
    prefersReducedMotion: false,
    audio: {
      bass: 0.1,
      beatPulse: 0,
      beatDetected: false,
      beatIntensity: 0,
      spectrumColumns: [0, 0, 0, 0],
    },
  });
  assert.deepEqual(paused.floorSpectrumColumns, spectrum);

  // Idle mode decays spectrum columns back to zero
  let decayed = state;
  for (let i = 0; i < 30; i++) {
    decayed = stepStageRoomState(decayed, {
      dtSec: 0.08,
      mode: "idle",
      prefersReducedMotion: false,
    });
  }
  assert.ok(decayed.floorSpectrumColumns.every((v) => v === 0));

  // Reduced motion disables floor spectrum bars
  const reduced = stepStageRoomState(state, {
    dtSec: 0.016,
    mode: "playing",
    prefersReducedMotion: true,
    audio: {
      bass: 0.95,
      beatPulse: 1,
      beatDetected: true,
      beatIntensity: 1,
      spectrumColumns: spectrum,
    },
  });
  assert.deepEqual(reduced.floorSpectrumColumns, []);
});

test("StageRoomScene integrates Cosmic Stage Wall stars/moon/aurora with mid/high audio bands and glossy floor sky reflections", () => {
  const geom = computeRoomGeometry(1280, 800);
  let state = createStageRoomState({
    mode: "playing",
    prefersReducedMotion: false,
  });

  state = stepStageRoomState(state, {
    dtSec: 0.05,
    mode: "playing",
    prefersReducedMotion: false,
    audio: {
      bass: 0.2,
      mid: 0.85,
      high: 0.8,
      beatPulse: 0.1,
      beatDetected: false,
      beatIntensity: 0,
    },
  });

  assert.ok(state.cosmicSky.auroraSwell > 0.3);
  assert.ok(state.cosmicSky.starShimmer > 0.3);

  const mock = createMockCanvas2DContext();
  renderStageRoomFrame(mock.ctx, state, geom);

  // Cosmic Stage Wall draws starfield and eclipsed ringed moon above the seam
  const skyArcs = mock.arcs.filter((a) => a.y < geom.seamY);
  assert.ok(skyArcs.length >= 40, "Expected stars and moon arcs on Stage Wall");
  const moonRings = mock.ellipses.filter((e) => e.y < geom.seamY);
  assert.ok(moonRings.length >= 2, "Expected ringed moon arcs on Stage Wall");

  // Glossy sky/aurora reflections appear on the Stage Floor near the rear corner seam
  const floorReflectionGrads = mock.gradients.filter(
    (g) => g.type === "radial" && g.y0 === geom.seamY,
  );
  assert.ok(
    floorReflectionGrads.length >= 1,
    "Expected glossy sky/aurora reflection wash anchored near the Stage Floor seam",
  );
});

test("createStageRoomRenderer falls back cleanly without DOM offscreen canvases and disposes safely", () => {
  const geom = computeRoomGeometry(1280, 800);
  const state = createStageRoomState({
    mode: "playing",
    prefersReducedMotion: false,
  });
  const mock = createMockCanvas2DContext();
  const renderer = createStageRoomRenderer();

  renderer.render(
    mock.ctx as unknown as CanvasRenderingContext2D,
    state,
    geom,
    2,
  );
  assert.equal(mock.saveDepth, 0);
  assert.ok(mock.strokeSegments.length > 0);

  renderer.dispose();
  renderer.dispose();
});
