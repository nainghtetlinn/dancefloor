import {
  type CosmicSkyCanvas2DContext,
  type CosmicSkyState,
  CYAN_CORE_RGB,
  CYAN_RGB,
  createCosmicSkyState,
  INDIGO_RGB,
  MAGENTA_CORE_RGB,
  MAGENTA_RGB,
  MAX_FRAME_DELTA_SEC,
  type RgbColor,
  renderCosmicAuroraBoost,
  renderCosmicDynamicElements,
  renderCosmicStageWall,
  renderCosmicStaticBase,
  rgba,
  STAGE_MOON_X_NORM,
  type StageAtmosphereMode,
  stepCosmicSkyState,
  VIOLET_RGB,
} from "./stage-cosmic-sky";

export type { RgbColor, StageAtmosphereMode };
export { MAX_FRAME_DELTA_SEC };

export const MAX_STAGE_CANVAS_DPR = 2;
export const STAGE_SEAM_Y_RATIO = 0.735;
export const STAGE_VANISHING_Y_OFFSET_RATIO = 0.145;
export const CUE_LANE_FADE_START_FLOOR_RATIO = 0.36;
export const FLOOR_DEPTH_LINE_COUNT = 8;
export const MAX_FLOOR_SPECTRUM_ROWS = 6;

export interface StageAudioFrameInput {
  bass: number;
  mid?: number;
  high?: number;
  beatPulse: number;
  beatDetected: boolean;
  beatIntensity: number;
  spectrumColumns?: readonly number[];
}

export interface StageRoomState {
  mode: StageAtmosphereMode;
  prefersReducedMotion: boolean;
  elapsedSec: number;
  isAnimating: boolean;
  seamGlow: number;
  lightingOpacity: number;
  gridOpacity: number;
  bassEnergy: number;
  beatPulse: number;
  floorSpectrumColumns: readonly number[];
  cosmicSky: CosmicSkyState;
}

export interface StageRoomStepInput {
  dtSec: number;
  mode: StageAtmosphereMode;
  prefersReducedMotion: boolean;
  audio?: StageAudioFrameInput;
}

export type StageRoomCanvas2DContext = CosmicSkyCanvas2DContext & {
  rect(x: number, y: number, w: number, h: number): void;
  clip(): void;
  fillRect(x: number, y: number, w: number, h: number): void;
};

export interface FloorDepthLine {
  y: number;
  depthRatio: number;
  alpha: number;
}

export interface FloorRadialLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  alpha: number;
}

export interface StageFloorGrid {
  depthLines: FloorDepthLine[];
  radialLines: FloorRadialLine[];
}

export interface CanvasViewportSize {
  width: number;
  height: number;
  dpr: number;
  pixelWidth: number;
  pixelHeight: number;
}

export interface StageRoomGeometry {
  width: number;
  height: number;
  seamY: number;
  wallHeight: number;
  floorHeight: number;
  vanishingX: number;
  vanishingY: number;
  cueFadeTopY: number;
}

/**
 * Computes clamped `devicePixelRatio` and integer backing pixel dimensions for
 * the full-viewport Play Stage 2D canvas.
 */
export function resolveCanvasViewportSize(
  width: number,
  height: number,
  devicePixelRatio = 1,
): CanvasViewportSize {
  const safeDpr =
    Number.isFinite(devicePixelRatio) && devicePixelRatio > 1
      ? Math.min(devicePixelRatio, MAX_STAGE_CANVAS_DPR)
      : 1;

  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return {
      width: 0,
      height: 0,
      dpr: safeDpr,
      pixelWidth: 0,
      pixelHeight: 0,
    };
  }

  return {
    width,
    height,
    dpr: safeDpr,
    pixelWidth: Math.max(1, Math.round(width * safeDpr)),
    pixelHeight: Math.max(1, Math.round(height * safeDpr)),
  };
}

/**
 * Computes the open two-plane room geometry (Stage Wall above `seamY`,
 * anchored perspective Stage Floor below `seamY`, with no side walls or ceiling).
 */
export function computeRoomGeometry(
  width: number,
  height: number,
): StageRoomGeometry {
  const safeWidth = Number.isFinite(width) && width > 0 ? width : 0;
  const safeHeight = Number.isFinite(height) && height > 0 ? height : 0;
  const seamY = safeHeight * STAGE_SEAM_Y_RATIO;
  const floorHeight = safeHeight - seamY;
  const vanishingX = safeWidth * 0.5;
  const vanishingY = Math.max(
    0,
    seamY - safeHeight * STAGE_VANISHING_Y_OFFSET_RATIO,
  );
  const cueFadeTopY = seamY + floorHeight * CUE_LANE_FADE_START_FLOOR_RATIO;

  return {
    width: safeWidth,
    height: safeHeight,
    seamY,
    wallHeight: seamY,
    floorHeight,
    vanishingX,
    vanishingY,
    cueFadeTopY,
  };
}

const EMPTY_FLOOR_GRID: StageFloorGrid = { depthLines: [], radialLines: [] };
const floorGridCache = new Map<string, StageFloorGrid>();
const MAX_FLOOR_GRID_CACHE = 8;

/**
 * Projects anchored 1-point perspective grid lines onto the Stage Floor so
 * lines remain physically attached to the rear Stage Wall corner seam.
 */
export function projectFloorGrid(geometry: StageRoomGeometry): StageFloorGrid {
  if (
    geometry.width <= 0 ||
    geometry.height <= 0 ||
    geometry.floorHeight <= 0
  ) {
    return EMPTY_FLOOR_GRID;
  }

  const key = `${geometry.width}:${geometry.height}:${geometry.seamY}:${geometry.vanishingY}`;
  const cached = floorGridCache.get(key);
  if (cached) {
    return cached;
  }

  const seamToVanishing = geometry.seamY - geometry.vanishingY;
  const bottomToVanishing = geometry.height - geometry.vanishingY;
  if (seamToVanishing <= 0 || bottomToVanishing <= seamToVanishing) {
    return EMPTY_FLOOR_GRID;
  }

  const depthRatioMin = seamToVanishing / bottomToVanishing;
  const depthLines: FloorDepthLine[] = [];

  for (let i = 1; i <= FLOOR_DEPTH_LINE_COUNT; i++) {
    const u = i / (FLOOR_DEPTH_LINE_COUNT + 1);
    const y =
      geometry.vanishingY + seamToVanishing / (1 - u * (1 - depthRatioMin));
    const alpha = 0.44 + 0.28 * Math.sin(u * Math.PI);
    depthLines.push({ y, depthRatio: u, alpha });
  }

  const seamStep = Math.max(54, Math.min(84, geometry.width * 0.065));
  const halfCount = Math.ceil((geometry.width * 0.5) / seamStep) + 1;
  const perspectiveScale = bottomToVanishing / seamToVanishing;
  const radialLines: FloorRadialLine[] = [];

  for (let k = -halfCount; k <= halfCount; k++) {
    const offsetAtSeam = k * seamStep;
    const x1 = geometry.vanishingX + offsetAtSeam;
    const x2 = geometry.vanishingX + offsetAtSeam * perspectiveScale;
    const edgeFalloff = Math.min(1, Math.abs(k) / Math.max(1, halfCount));
    const alpha = 0.72 - 0.34 * edgeFalloff;
    radialLines.push({
      x1,
      y1: geometry.seamY,
      x2,
      y2: geometry.height,
      alpha,
    });
  }

  const grid: StageFloorGrid = { depthLines, radialLines };
  if (floorGridCache.size >= MAX_FLOOR_GRID_CACHE) {
    const oldestKey = floorGridCache.keys().next().value;
    if (oldestKey !== undefined) floorGridCache.delete(oldestKey);
  }
  floorGridCache.set(key, grid);
  return grid;
}

function resolveAtmosphereIntensities(
  mode: StageAtmosphereMode,
  prefersReducedMotion: boolean,
  bassEnergy: number,
  beatPulse: number,
): Pick<
  StageRoomState,
  "isAnimating" | "seamGlow" | "lightingOpacity" | "gridOpacity"
> {
  if (mode === "paused") {
    return {
      isAnimating: false,
      seamGlow: 0.48,
      lightingOpacity: 0.42,
      gridOpacity: 0.48,
    };
  }

  const isPlaying = mode === "playing";
  const baseSeam = isPlaying ? 0.94 : 0.78;
  const baseLighting = isPlaying ? 0.92 : 0.74;
  const baseGrid = isPlaying ? 0.9 : 0.74;

  if (prefersReducedMotion) {
    return {
      isAnimating: false,
      seamGlow: baseSeam,
      lightingOpacity: baseLighting,
      gridOpacity: baseGrid,
    };
  }

  const audioGridBoost = isPlaying ? bassEnergy * 0.24 + beatPulse * 0.34 : 0;

  return {
    isAnimating: true,
    seamGlow: baseSeam,
    lightingOpacity: baseLighting,
    gridOpacity: baseGrid + audioGridBoost,
  };
}

/**
 * Creates the initial simulation state for the Play Stage two-plane room.
 */
export function createStageRoomState(
  options: { mode?: StageAtmosphereMode; prefersReducedMotion?: boolean } = {},
): StageRoomState {
  const mode = options.mode ?? "idle";
  const prefersReducedMotion = options.prefersReducedMotion ?? false;
  const elapsedSec = 0;

  return {
    mode,
    prefersReducedMotion,
    elapsedSec,
    bassEnergy: 0,
    beatPulse: 0,
    floorSpectrumColumns: [],
    cosmicSky: createCosmicSkyState(),
    ...resolveAtmosphereIntensities(mode, prefersReducedMotion, 0, 0),
  };
}

function advanceFloorEffects(
  state: StageRoomState,
  clampedDt: number,
  mode: StageAtmosphereMode,
  prefersReducedMotion: boolean,
  audio?: StageAudioFrameInput,
): Pick<StageRoomState, "floorSpectrumColumns" | "bassEnergy" | "beatPulse"> {
  if (prefersReducedMotion) {
    return {
      floorSpectrumColumns: [],
      bassEnergy: 0,
      beatPulse: 0,
    };
  }

  if (mode === "paused") {
    return {
      floorSpectrumColumns: state.floorSpectrumColumns,
      bassEnergy: state.bassEnergy,
      beatPulse: state.beatPulse,
    };
  }

  const decay = Math.exp(-6 * clampedDt);
  const bassEnergy =
    mode === "playing" && audio ? audio.bass : state.bassEnergy * decay;
  const beatPulse =
    mode === "playing" && audio ? audio.beatPulse : state.beatPulse * decay;

  let floorSpectrumColumns: readonly number[];
  const prevCols = Array.isArray(state.floorSpectrumColumns)
    ? state.floorSpectrumColumns
    : [];
  if (mode === "playing" && audio?.spectrumColumns) {
    floorSpectrumColumns = audio.spectrumColumns;
  } else {
    const colDecay = Math.exp(-8 * clampedDt);
    floorSpectrumColumns = prevCols.map((val) => {
      const next = val * colDecay;
      return next < 0.004 ? 0 : next;
    });
  }

  return {
    floorSpectrumColumns,
    bassEnergy,
    beatPulse,
  };
}

/**
 * Advances the Play Stage two-plane room state for one frame while freezing
 * motion in `paused` mode or when `prefers-reduced-motion: reduce` is active.
 */
export function stepStageRoomState(
  state: StageRoomState,
  input: StageRoomStepInput,
): StageRoomState {
  const { mode, prefersReducedMotion, audio } = input;
  const clampedDt =
    Number.isFinite(input.dtSec) && input.dtSec > 0
      ? Math.min(input.dtSec, MAX_FRAME_DELTA_SEC)
      : 0;
  const shouldAdvance = !prefersReducedMotion && mode !== "paused";
  const elapsedSec = shouldAdvance
    ? state.elapsedSec + clampedDt
    : state.elapsedSec;
  const effects = advanceFloorEffects(
    state,
    clampedDt,
    mode,
    prefersReducedMotion,
    audio,
  );
  const cosmicSky = stepCosmicSkyState(
    state.cosmicSky ?? createCosmicSkyState(),
    {
      dtSec: clampedDt,
      mode,
      prefersReducedMotion,
      midEnergy: mode === "playing" && audio ? (audio.mid ?? 0) : 0,
      highEnergy: mode === "playing" && audio ? (audio.high ?? 0) : 0,
    },
  );

  return {
    mode,
    prefersReducedMotion,
    elapsedSec,
    ...effects,
    cosmicSky,
    ...resolveAtmosphereIntensities(
      mode,
      prefersReducedMotion,
      effects.bassEnergy,
      effects.beatPulse,
    ),
  };
}

interface CornerStageLightSpec {
  originXRatio: number;
  targetXRatio: number;
  beamHalfSpanRatio: number;
  color: RgbColor;
}

const STAGE_LIGHT_CORNERS: readonly CornerStageLightSpec[] = [
  {
    originXRatio: 0.08,
    targetXRatio: 0.42,
    beamHalfSpanRatio: 0.24,
    color: CYAN_RGB,
  },
  {
    originXRatio: 0.92,
    targetXRatio: 0.58,
    beamHalfSpanRatio: 0.24,
    color: MAGENTA_RGB,
  },
];

function drawWallSkyAndHorizon(
  ctx: StageRoomCanvas2DContext,
  geometry: StageRoomGeometry,
  seamGlow: number,
): void {
  const { width, seamY, vanishingX } = geometry;

  const skyGrad = ctx.createLinearGradient(0, 0, 0, seamY);
  skyGrad.addColorStop(0, "#050614");
  skyGrad.addColorStop(0.48, "#0a0c26");
  skyGrad.addColorStop(0.84, "#13143b");
  skyGrad.addColorStop(1, "#1c184c");
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, width, seamY);

  // Subtle lower-wall atmospheric depth behind the Main Stage without cluttering upper sky
  const horizonGlowRadius = Math.max(width, seamY) * 0.55;
  const horizonGlow = ctx.createRadialGradient(
    vanishingX,
    seamY,
    0,
    vanishingX,
    seamY,
    horizonGlowRadius,
  );
  horizonGlow.addColorStop(0, rgba(VIOLET_RGB, 0.2 * seamGlow));
  horizonGlow.addColorStop(0.45, rgba(INDIGO_RGB, 0.22 * seamGlow));
  horizonGlow.addColorStop(1, "rgba(5, 6, 20, 0)");
  ctx.fillStyle = horizonGlow;
  ctx.fillRect(0, 0, width, seamY);
}

function drawStageWall(
  ctx: StageRoomCanvas2DContext,
  geometry: StageRoomGeometry,
  state: StageRoomState,
): void {
  const { width, seamY } = geometry;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, width, seamY);
  ctx.clip();

  drawWallSkyAndHorizon(ctx, geometry, state.seamGlow);

  renderCosmicStageWall({
    ctx,
    width,
    wallHeight: seamY,
    elapsedSec: state.elapsedSec,
    skyState: state.cosmicSky ?? createCosmicSkyState(),
    mode: state.mode,
    prefersReducedMotion: state.prefersReducedMotion,
  });

  ctx.restore();
}

function drawStageLightingWashes(
  ctx: StageRoomCanvas2DContext,
  geometry: StageRoomGeometry,
  lightingOpacity: number,
): void {
  const { width, height, seamY } = geometry;

  for (const corner of STAGE_LIGHT_CORNERS) {
    const originX = width * corner.originXRatio;
    const targetX = width * corner.targetXRatio;
    const topHalf = width * 0.1;
    const bottomHalf = width * corner.beamHalfSpanRatio;

    const beamGrad = ctx.createLinearGradient(originX, 0, targetX, seamY);
    beamGrad.addColorStop(0, rgba(corner.color, 0.15 * lightingOpacity));
    beamGrad.addColorStop(0.5, rgba(corner.color, 0.055 * lightingOpacity));
    beamGrad.addColorStop(1, rgba(corner.color, 0));

    ctx.beginPath();
    ctx.moveTo(originX - topHalf, 0);
    ctx.lineTo(originX + topHalf, 0);
    ctx.lineTo(targetX + bottomHalf, seamY);
    ctx.lineTo(targetX - bottomHalf, seamY);
    ctx.closePath();
    ctx.fillStyle = beamGrad;
    ctx.fill();

    // Soft upper-corner ambient wash that avoids washing out the central night sky
    const cornerWashRadius = Math.max(width, height) * 0.44;
    const cornerWash = ctx.createRadialGradient(
      originX,
      height * 0.06,
      0,
      originX,
      height * 0.06,
      cornerWashRadius,
    );
    cornerWash.addColorStop(0, rgba(corner.color, 0.11 * lightingOpacity));
    cornerWash.addColorStop(1, rgba(corner.color, 0));
    ctx.fillStyle = cornerWash;
    ctx.fillRect(0, 0, width, seamY);
  }
}

function lerpRayX(ray: FloorRadialLine, yFraction: number): number {
  return ray.x1 + (ray.x2 - ray.x1) * yFraction;
}

function resolveSpectrumCellColor(rowFraction: number): RgbColor {
  if (rowFraction < 0.35) return CYAN_RGB;
  if (rowFraction < 0.7) return VIOLET_RGB;
  return MAGENTA_RGB;
}

/**
 * Renders Wave.js Example 2 (`Cubes`-style) stacked discrete grid cells across
 * the anchored perspective Stage Floor columns in response to live FFT spectrum bins.
 */
function drawFloorSpectrumCells(
  ctx: StageRoomCanvas2DContext,
  geometry: StageRoomGeometry,
  grid: StageFloorGrid,
  spectrumColumns: readonly number[],
  mode: StageAtmosphereMode,
): void {
  if (
    spectrumColumns.length === 0 ||
    grid.radialLines.length < 2 ||
    grid.depthLines.length === 0
  ) {
    return;
  }

  const { seamY, floorHeight } = geometry;
  const columnCount = grid.radialLines.length - 1;
  const maxRows = Math.min(MAX_FLOOR_SPECTRUM_ROWS, grid.depthLines.length);
  const modeDim = mode === "paused" ? 0.6 : 1;

  for (let col = 0; col < columnCount; col++) {
    const sampleIdx = Math.min(
      spectrumColumns.length - 1,
      Math.floor((col / columnCount) * spectrumColumns.length),
    );
    const rawEnergy = spectrumColumns[sampleIdx];
    if (!Number.isFinite(rawEnergy) || rawEnergy <= 0.03) continue;

    // Gentle high-frequency visual lift so treble columns animate comparably to bass
    const columnRatio = col / Math.max(1, columnCount - 1);
    const energy = Math.min(1, rawEnergy * (1 + 0.3 * columnRatio));
    const litRows = Math.min(maxRows, Math.ceil(energy * maxRows));
    const leftRay = grid.radialLines[col];
    const rightRay = grid.radialLines[col + 1];

    for (let row = 0; row < litRows; row++) {
      const rowTopY = row === 0 ? seamY : grid.depthLines[row - 1].y;
      const rowBottomY = grid.depthLines[row].y;
      const rowHeight = rowBottomY - rowTopY;
      const padY = rowHeight * 0.14;
      const cellTopY = rowTopY + padY;
      const cellBottomY = rowBottomY - padY;

      const topFraction = (cellTopY - seamY) / Math.max(1, floorHeight);
      const bottomFraction = (cellBottomY - seamY) / Math.max(1, floorHeight);

      const topLeftX = lerpRayX(leftRay, topFraction);
      const topRightX = lerpRayX(rightRay, topFraction);
      const bottomLeftX = lerpRayX(leftRay, bottomFraction);
      const bottomRightX = lerpRayX(rightRay, bottomFraction);

      const topPadX = (topRightX - topLeftX) * 0.1;
      const bottomPadX = (bottomRightX - bottomLeftX) * 0.1;

      const rowFraction = row / Math.max(1, maxRows - 1);
      const color = resolveSpectrumCellColor(rowFraction);
      const cellAlpha =
        (0.36 + 0.38 * energy) * (1 - rowFraction * 0.25) * modeDim;

      ctx.beginPath();
      ctx.moveTo(topLeftX + topPadX, cellTopY);
      ctx.lineTo(topRightX - topPadX, cellTopY);
      ctx.lineTo(bottomRightX - bottomPadX, cellBottomY);
      ctx.lineTo(bottomLeftX + bottomPadX, cellBottomY);
      ctx.closePath();
      ctx.fillStyle = rgba(color, cellAlpha);
      ctx.fill();
    }
  }
}

function drawFloorBaseGradient(
  ctx: StageRoomCanvas2DContext,
  geometry: StageRoomGeometry,
): void {
  const { width, height, seamY, floorHeight } = geometry;
  const floorGrad = ctx.createLinearGradient(0, seamY, 0, height);
  floorGrad.addColorStop(0, "#0c0a26");
  floorGrad.addColorStop(0.45, "#08071b");
  floorGrad.addColorStop(1, "#04040e");
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, seamY, width, floorHeight);
}

function drawFloorReflectionWash(
  ctx: StageRoomCanvas2DContext,
  geometry: StageRoomGeometry,
  auroraReflectStrength: number,
): void {
  if (auroraReflectStrength <= 0) return;
  const { width, seamY, floorHeight, vanishingX } = geometry;
  const reflectRadius = Math.max(width * 0.34, floorHeight * 1.1);
  const reflectionSources: readonly {
    x: number;
    color: RgbColor;
    alpha: number;
  }[] = [
    { x: vanishingX * 0.65, color: CYAN_RGB, alpha: 0.12 },
    { x: width * STAGE_MOON_X_NORM, color: MAGENTA_RGB, alpha: 0.1 },
  ];

  for (const src of reflectionSources) {
    const reflectGrad = ctx.createRadialGradient(
      src.x,
      seamY,
      0,
      src.x,
      seamY,
      reflectRadius,
    );
    reflectGrad.addColorStop(
      0,
      rgba(src.color, src.alpha * auroraReflectStrength),
    );
    reflectGrad.addColorStop(
      0.55,
      rgba(VIOLET_RGB, 0.045 * auroraReflectStrength),
    );
    reflectGrad.addColorStop(1, rgba(src.color, 0));
    ctx.fillStyle = reflectGrad;
    ctx.fillRect(0, seamY, width, floorHeight);
  }
}

function drawFloorLightPools(
  ctx: StageRoomCanvas2DContext,
  geometry: StageRoomGeometry,
  lightingOpacity: number,
): void {
  const { width, seamY, floorHeight } = geometry;
  const poolCenterY = seamY + floorHeight * 0.25;
  const poolRadius = Math.max(width * 0.28, floorHeight * 0.9);
  for (const corner of STAGE_LIGHT_CORNERS) {
    const poolX = width * corner.targetXRatio;
    const poolGrad = ctx.createRadialGradient(
      poolX,
      poolCenterY,
      0,
      poolX,
      poolCenterY,
      poolRadius,
    );
    poolGrad.addColorStop(0, rgba(corner.color, 0.13 * lightingOpacity));
    poolGrad.addColorStop(1, rgba(corner.color, 0));
    ctx.fillStyle = poolGrad;
    ctx.fillRect(0, seamY, width, floorHeight);
  }
}

function drawFloorGridLines(
  ctx: StageRoomCanvas2DContext,
  geometry: StageRoomGeometry,
  grid: StageFloorGrid,
  gridOpacity: number,
): void {
  const { width } = geometry;

  ctx.lineWidth = 1;
  for (const ray of grid.radialLines) {
    ctx.beginPath();
    ctx.strokeStyle = rgba(CYAN_RGB, ray.alpha * gridOpacity * 0.44);
    ctx.moveTo(ray.x1, ray.y1);
    ctx.lineTo(ray.x2, ray.y2);
    ctx.stroke();
  }

  for (const depthLine of grid.depthLines) {
    ctx.beginPath();
    ctx.strokeStyle = rgba(MAGENTA_RGB, depthLine.alpha * gridOpacity * 0.42);
    ctx.moveTo(0, depthLine.y);
    ctx.lineTo(width, depthLine.y);
    ctx.stroke();
  }
}

function drawCueFadeOverlay(
  ctx: StageRoomCanvas2DContext,
  geometry: StageRoomGeometry,
): void {
  const { width, height, cueFadeTopY } = geometry;
  const cueFadeHeight = height - cueFadeTopY;
  if (cueFadeHeight <= 0) return;

  const cueFade = ctx.createLinearGradient(0, cueFadeTopY, 0, height);
  cueFade.addColorStop(0, "rgba(4, 4, 12, 0)");
  cueFade.addColorStop(0.45, "rgba(4, 4, 12, 0.72)");
  cueFade.addColorStop(1, "rgba(3, 3, 10, 0.94)");
  ctx.fillStyle = cueFade;
  ctx.fillRect(0, cueFadeTopY, width, cueFadeHeight);
}

function drawStageFloor(
  ctx: StageRoomCanvas2DContext,
  geometry: StageRoomGeometry,
  state: StageRoomState,
): void {
  const { width, seamY, floorHeight } = geometry;
  const grid = projectFloorGrid(geometry);

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, seamY, width, floorHeight);
  ctx.clip();

  drawFloorBaseGradient(ctx, geometry);

  // Glossy Stage Wall sky/aurora reflection washes near the rear corner seam
  const auroraReflectStrength =
    (0.75 + (state.cosmicSky?.auroraSwell ?? 0) * 0.55) * state.seamGlow;
  drawFloorReflectionWash(ctx, geometry, auroraReflectStrength);

  // Subtle Stage Lighting floor pools framing the Main Stage
  drawFloorLightPools(ctx, geometry, state.lightingOpacity);

  // Stacked perspective grid equalizer cells (Wave.js Example 2 Cubes style)
  drawFloorSpectrumCells(
    ctx,
    geometry,
    grid,
    state.floorSpectrumColumns ?? [],
    state.mode,
  );

  drawFloorGridLines(ctx, geometry, grid, state.gridOpacity);
  drawCueFadeOverlay(ctx, geometry);

  ctx.restore();
}

function drawWallFloorSeam(
  ctx: StageRoomCanvas2DContext,
  geometry: StageRoomGeometry,
  glow: number,
): void {
  const { width, seamY } = geometry;

  // Soft vertical bloom straddling the wall-meets-floor corner seam
  const bloomHalfHeight = 20;
  const seamBloom = ctx.createLinearGradient(
    0,
    seamY - bloomHalfHeight,
    0,
    seamY + bloomHalfHeight,
  );
  seamBloom.addColorStop(0, rgba(CYAN_RGB, 0));
  seamBloom.addColorStop(0.45, rgba(CYAN_RGB, 0.24 * glow));
  seamBloom.addColorStop(0.5, rgba(MAGENTA_RGB, 0.28 * glow));
  seamBloom.addColorStop(0.58, rgba(CYAN_RGB, 0.18 * glow));
  seamBloom.addColorStop(1, rgba(CYAN_RGB, 0));
  ctx.fillStyle = seamBloom;
  ctx.fillRect(0, seamY - bloomHalfHeight, width, bloomHalfHeight * 2);

  // Crisp glowing neon corner seam line behind the Main Stage
  const seamGrad = ctx.createLinearGradient(0, seamY, width, seamY);
  seamGrad.addColorStop(0, rgba(CYAN_RGB, 0.35 * glow));
  seamGrad.addColorStop(0.25, rgba(CYAN_RGB, 0.78 * glow));
  seamGrad.addColorStop(0.5, rgba(CYAN_CORE_RGB, 0.95 * glow));
  seamGrad.addColorStop(0.75, rgba(MAGENTA_CORE_RGB, 0.78 * glow));
  seamGrad.addColorStop(1, rgba(MAGENTA_RGB, 0.35 * glow));

  ctx.beginPath();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = rgba(CYAN_RGB, 0.22 * glow);
  ctx.moveTo(0, seamY);
  ctx.lineTo(width, seamY);
  ctx.stroke();

  ctx.beginPath();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = seamGrad;
  ctx.moveTo(0, seamY);
  ctx.lineTo(width, seamY);
  ctx.stroke();
}

/**
 * Renders the Play Stage open two-plane room (Stage Wall, Stage Lighting washes,
 * anchored perspective Stage Floor, Cue Lane dark fade, and glowing corner seam)
 * onto a 2D canvas context.
 */
export function renderStageRoomFrame(
  ctx: StageRoomCanvas2DContext,
  state: StageRoomState,
  geometry: StageRoomGeometry,
): void {
  if (
    geometry.width <= 0 ||
    geometry.height <= 0 ||
    geometry.floorHeight <= 0
  ) {
    return;
  }

  ctx.save();
  drawStageWall(ctx, geometry, state);
  drawStageLightingWashes(ctx, geometry, state.lightingOpacity);
  drawStageFloor(ctx, geometry, state);
  drawWallFloorSeam(ctx, geometry, state.seamGlow);
  ctx.restore();
}

const GRID_CACHE_ALPHA_SCALE = 1.5;

interface PrecomputedSpectrumQuad {
  x0: number;
  y0: number;
  x1: number;
  x2: number;
  x3: number;
  y2: number;
  color: RgbColor;
  rowFactor: number;
}

interface CachedLayerSet {
  key: string;
  width: number;
  height: number;
  baseCanvas: HTMLCanvasElement;
  auroraCanvas: HTMLCanvasElement | null;
  wallLightingCanvas: HTMLCanvasElement;
  floorGridCanvas: HTMLCanvasElement;
  foregroundCanvas: HTMLCanvasElement;
  columnCount: number;
  maxRows: number;
  columnRatios: Float32Array;
  spectrumQuads: readonly PrecomputedSpectrumQuad[];
}

export interface StageRoomRenderer {
  render: (
    ctx: CanvasRenderingContext2D,
    state: StageRoomState,
    geometry: StageRoomGeometry,
    dpr: number,
  ) => void;
  dispose: () => void;
}

function createOffscreenLayer(
  pixelWidth: number,
  pixelHeight: number,
  dpr: number,
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = pixelWidth;
  canvas.height = pixelHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { canvas, ctx };
}

function releaseCanvas(canvas: HTMLCanvasElement | null): void {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}

function buildSpectrumQuads(
  geometry: StageRoomGeometry,
  grid: StageFloorGrid,
): {
  columnCount: number;
  maxRows: number;
  columnRatios: Float32Array;
  spectrumQuads: PrecomputedSpectrumQuad[];
} {
  if (grid.radialLines.length < 2 || grid.depthLines.length === 0) {
    return {
      columnCount: 0,
      maxRows: 0,
      columnRatios: new Float32Array(0),
      spectrumQuads: [],
    };
  }

  const { seamY, floorHeight } = geometry;
  const columnCount = grid.radialLines.length - 1;
  const maxRows = Math.min(MAX_FLOOR_SPECTRUM_ROWS, grid.depthLines.length);
  const columnRatios = new Float32Array(columnCount);
  const spectrumQuads: PrecomputedSpectrumQuad[] = new Array(
    columnCount * maxRows,
  );
  const safeFloorHeight = Math.max(1, floorHeight);

  for (let col = 0; col < columnCount; col++) {
    columnRatios[col] = col / Math.max(1, columnCount - 1);
    const leftRay = grid.radialLines[col];
    const rightRay = grid.radialLines[col + 1];

    for (let row = 0; row < maxRows; row++) {
      const rowTopY = row === 0 ? seamY : grid.depthLines[row - 1].y;
      const rowBottomY = grid.depthLines[row].y;
      const padY = (rowBottomY - rowTopY) * 0.14;
      const cellTopY = rowTopY + padY;
      const cellBottomY = rowBottomY - padY;

      const topFraction = (cellTopY - seamY) / safeFloorHeight;
      const bottomFraction = (cellBottomY - seamY) / safeFloorHeight;

      const topLeftX = lerpRayX(leftRay, topFraction);
      const topRightX = lerpRayX(rightRay, topFraction);
      const bottomLeftX = lerpRayX(leftRay, bottomFraction);
      const bottomRightX = lerpRayX(rightRay, bottomFraction);

      const topPadX = (topRightX - topLeftX) * 0.1;
      const bottomPadX = (bottomRightX - bottomLeftX) * 0.1;

      const rowFraction = row / Math.max(1, maxRows - 1);
      spectrumQuads[col * maxRows + row] = {
        x0: topLeftX + topPadX,
        y0: cellTopY,
        x1: topRightX - topPadX,
        x2: bottomRightX - bottomPadX,
        x3: bottomLeftX + bottomPadX,
        y2: cellBottomY,
        color: resolveSpectrumCellColor(rowFraction),
        rowFactor: 1 - rowFraction * 0.25,
      };
    }
  }

  return { columnCount, maxRows, columnRatios, spectrumQuads };
}

function buildCachedLayerSet(
  geometry: StageRoomGeometry,
  dpr: number,
  mode: StageAtmosphereMode,
  prefersReducedMotion: boolean,
  key: string,
): CachedLayerSet | null {
  const { width, height, seamY, floorHeight } = geometry;
  const pixelWidth = Math.max(1, Math.round(width * dpr));
  const pixelHeight = Math.max(1, Math.round(height * dpr));

  const base = createOffscreenLayer(pixelWidth, pixelHeight, dpr);
  const wallLighting = createOffscreenLayer(pixelWidth, pixelHeight, dpr);
  const floorGrid = createOffscreenLayer(pixelWidth, pixelHeight, dpr);
  const foreground = createOffscreenLayer(pixelWidth, pixelHeight, dpr);
  if (!base || !wallLighting || !floorGrid || !foreground) {
    releaseCanvas(base?.canvas ?? null);
    releaseCanvas(wallLighting?.canvas ?? null);
    releaseCanvas(floorGrid?.canvas ?? null);
    releaseCanvas(foreground?.canvas ?? null);
    return null;
  }

  const intensities = resolveAtmosphereIntensities(
    mode,
    prefersReducedMotion,
    0,
    0,
  );
  const grid = projectFloorGrid(geometry);

  // 1. Base static wall + floor layer
  base.ctx.save();
  base.ctx.beginPath();
  base.ctx.rect(0, 0, width, seamY);
  base.ctx.clip();
  drawWallSkyAndHorizon(base.ctx, geometry, intensities.seamGlow);
  renderCosmicStaticBase({
    ctx: base.ctx,
    width,
    wallHeight: seamY,
    mode,
  });
  base.ctx.restore();

  base.ctx.save();
  base.ctx.beginPath();
  base.ctx.rect(0, seamY, width, floorHeight);
  base.ctx.clip();
  drawFloorBaseGradient(base.ctx, geometry);
  drawFloorReflectionWash(base.ctx, geometry, 0.75 * intensities.seamGlow);
  drawFloorLightPools(base.ctx, geometry, intensities.lightingOpacity);
  base.ctx.restore();

  // 2. Optional audio-reactive aurora swell delta (playing mode with motion)
  let auroraCanvas: HTMLCanvasElement | null = null;
  if (mode === "playing" && !prefersReducedMotion) {
    const aurora = createOffscreenLayer(pixelWidth, pixelHeight, dpr);
    if (aurora) {
      aurora.ctx.save();
      aurora.ctx.beginPath();
      aurora.ctx.rect(0, 0, width, seamY);
      aurora.ctx.clip();
      renderCosmicAuroraBoost({
        ctx: aurora.ctx,
        width,
        wallHeight: seamY,
      });
      aurora.ctx.restore();

      aurora.ctx.save();
      aurora.ctx.beginPath();
      aurora.ctx.rect(0, seamY, width, floorHeight);
      aurora.ctx.clip();
      drawFloorReflectionWash(
        aurora.ctx,
        geometry,
        0.55 * intensities.seamGlow,
      );
      aurora.ctx.restore();
      auroraCanvas = aurora.canvas;
    }
  }

  // 3. Static corner stage lighting washes above stars
  drawStageLightingWashes(
    wallLighting.ctx,
    geometry,
    intensities.lightingOpacity,
  );

  // 4. Static perspective floor grid lines at max opacity scale
  floorGrid.ctx.save();
  floorGrid.ctx.beginPath();
  floorGrid.ctx.rect(0, seamY, width, floorHeight);
  floorGrid.ctx.clip();
  drawFloorGridLines(floorGrid.ctx, geometry, grid, GRID_CACHE_ALPHA_SCALE);
  floorGrid.ctx.restore();

  // 5. Foreground Cue Lane dark fade + wall-floor neon seam
  foreground.ctx.save();
  foreground.ctx.beginPath();
  foreground.ctx.rect(0, seamY, width, floorHeight);
  foreground.ctx.clip();
  drawCueFadeOverlay(foreground.ctx, geometry);
  foreground.ctx.restore();
  drawWallFloorSeam(foreground.ctx, geometry, intensities.seamGlow);

  const { columnCount, maxRows, columnRatios, spectrumQuads } =
    buildSpectrumQuads(geometry, grid);

  return {
    key,
    width,
    height,
    baseCanvas: base.canvas,
    auroraCanvas,
    wallLightingCanvas: wallLighting.canvas,
    floorGridCanvas: floorGrid.canvas,
    foregroundCanvas: foreground.canvas,
    columnCount,
    maxRows,
    columnRatios,
    spectrumQuads,
  };
}

function drawPrecomputedSpectrumCells(
  ctx: CanvasRenderingContext2D,
  geometry: StageRoomGeometry,
  cache: CachedLayerSet,
  spectrumColumns: readonly number[],
  mode: StageAtmosphereMode,
): void {
  const { columnCount, maxRows, columnRatios, spectrumQuads } = cache;
  if (spectrumColumns.length === 0 || columnCount === 0 || maxRows === 0) {
    return;
  }

  const modeDim = mode === "paused" ? 0.6 : 1;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, geometry.seamY, geometry.width, geometry.floorHeight);
  ctx.clip();

  for (let col = 0; col < columnCount; col++) {
    const sampleIdx = Math.min(
      spectrumColumns.length - 1,
      Math.floor((col / columnCount) * spectrumColumns.length),
    );
    const rawEnergy = spectrumColumns[sampleIdx];
    if (!Number.isFinite(rawEnergy) || rawEnergy <= 0.03) continue;

    const energy = Math.min(1, rawEnergy * (1 + 0.3 * columnRatios[col]));
    const litRows = Math.min(maxRows, Math.ceil(energy * maxRows));
    const energyAlpha = (0.36 + 0.38 * energy) * modeDim;
    const baseOffset = col * maxRows;

    for (let row = 0; row < litRows; row++) {
      const quad = spectrumQuads[baseOffset + row];
      ctx.beginPath();
      ctx.moveTo(quad.x0, quad.y0);
      ctx.lineTo(quad.x1, quad.y0);
      ctx.lineTo(quad.x2, quad.y2);
      ctx.lineTo(quad.x3, quad.y2);
      ctx.closePath();
      ctx.fillStyle = rgba(quad.color, energyAlpha * quad.rowFactor);
      ctx.fill();
    }
  }

  ctx.restore();
}

/**
 * Creates a cached 2D canvas renderer for `StageRoomBackdrop` that bakes static
 * gradients, moon, constellations, floor pools, grid lines, and seam overlays
 * onto offscreen canvases and composites only dynamic elements per frame.
 */
export function createStageRoomRenderer(): StageRoomRenderer {
  let cache: CachedLayerSet | null = null;

  const disposeCache = () => {
    if (!cache) return;
    releaseCanvas(cache.baseCanvas);
    releaseCanvas(cache.auroraCanvas);
    releaseCanvas(cache.wallLightingCanvas);
    releaseCanvas(cache.floorGridCanvas);
    releaseCanvas(cache.foregroundCanvas);
    cache = null;
  };

  return {
    render(ctx, state, geometry, dpr) {
      if (
        geometry.width <= 0 ||
        geometry.height <= 0 ||
        geometry.floorHeight <= 0
      ) {
        return;
      }

      const safeDpr =
        Number.isFinite(dpr) && dpr > 1
          ? Math.min(dpr, MAX_STAGE_CANVAS_DPR)
          : 1;
      const cacheKey = `${geometry.width}:${geometry.height}:${safeDpr}:${state.mode}:${state.prefersReducedMotion ? 1 : 0}`;

      if (!cache || cache.key !== cacheKey) {
        disposeCache();
        cache = buildCachedLayerSet(
          geometry,
          safeDpr,
          state.mode,
          state.prefersReducedMotion,
          cacheKey,
        );
      }

      if (!cache) {
        renderStageRoomFrame(ctx, state, geometry);
        return;
      }

      const { width, height, seamY } = geometry;
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.drawImage(cache.baseCanvas, 0, 0, width, height);

      const auroraSwell = state.cosmicSky?.auroraSwell ?? 0;
      if (cache.auroraCanvas && auroraSwell > 0.005) {
        ctx.globalAlpha = Math.min(1, auroraSwell);
        ctx.drawImage(cache.auroraCanvas, 0, 0, width, height);
        ctx.globalAlpha = 1;
      }

      // Clip twinkling stars & shooting stars strictly above the wall-floor seam
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, width, seamY);
      ctx.clip();
      renderCosmicDynamicElements({
        ctx,
        width,
        wallHeight: seamY,
        elapsedSec: state.elapsedSec,
        skyState: state.cosmicSky ?? createCosmicSkyState(),
        mode: state.mode,
        prefersReducedMotion: state.prefersReducedMotion,
      });
      ctx.restore();

      ctx.drawImage(cache.wallLightingCanvas, 0, 0, width, height);

      if (state.floorSpectrumColumns && state.floorSpectrumColumns.length > 0) {
        drawPrecomputedSpectrumCells(
          ctx,
          geometry,
          cache,
          state.floorSpectrumColumns,
          state.mode,
        );
      }

      ctx.globalAlpha = Math.max(
        0,
        Math.min(1, state.gridOpacity / GRID_CACHE_ALPHA_SCALE),
      );
      ctx.drawImage(cache.floorGridCanvas, 0, 0, width, height);
      ctx.globalAlpha = 1;

      ctx.drawImage(cache.foregroundCanvas, 0, 0, width, height);
      ctx.restore();
    },
    dispose: disposeCache,
  };
}
