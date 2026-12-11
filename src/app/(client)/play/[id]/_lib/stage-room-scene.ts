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
  renderCosmicStageWall,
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
export const MAX_ACTIVE_SHOCKWAVES = 4;
export const SHOCKWAVE_DURATION_SEC = 0.78;
export const SEAM_TILE_DECAY_RATE = 2.2;

export type StageAccentVariant = "cyan" | "magenta";

export interface FloorShockwave {
  id: number;
  progress: number;
  intensity: number;
  variant: StageAccentVariant;
}

export interface FloorSeamTile {
  columnOffset: number;
  intensity: number;
  variant: StageAccentVariant;
}

export interface StageAudioFrameInput {
  bass: number;
  mid?: number;
  high?: number;
  beatPulse: number;
  beatDetected: boolean;
  beatIntensity: number;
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
  nextBeatId: number;
  shockwaves: readonly FloorShockwave[];
  seamTiles: readonly FloorSeamTile[];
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
    return { depthLines: [], radialLines: [] };
  }

  const seamToVanishing = geometry.seamY - geometry.vanishingY;
  const bottomToVanishing = geometry.height - geometry.vanishingY;
  if (seamToVanishing <= 0 || bottomToVanishing <= seamToVanishing) {
    return { depthLines: [], radialLines: [] };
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

  return { depthLines, radialLines };
}

const SEAM_TILE_PATTERNS: readonly (readonly number[])[] = [
  [-4, -1, 2],
  [-3, 0, 3],
  [-5, -2, 1, 4],
  [-2, 0, 2],
];

function resolveAtmosphereIntensities(
  mode: StageAtmosphereMode,
  elapsedSec: number,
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

  const waveRate = isPlaying ? 2.1 : 1.1;
  const breath = Math.sin(elapsedSec * waveRate);
  const audioGridBoost = isPlaying ? bassEnergy * 0.24 + beatPulse * 0.34 : 0;

  return {
    isAnimating: true,
    seamGlow: baseSeam + breath * (isPlaying ? 0.06 : 0.07),
    lightingOpacity: baseLighting + breath * (isPlaying ? 0.07 : 0.08),
    gridOpacity: baseGrid + breath * (isPlaying ? 0.05 : 0.04) + audioGridBoost,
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
    nextBeatId: 0,
    shockwaves: [],
    seamTiles: [],
    cosmicSky: createCosmicSkyState(),
    ...resolveAtmosphereIntensities(
      mode,
      elapsedSec,
      prefersReducedMotion,
      0,
      0,
    ),
  };
}

function advanceFloorEffects(
  state: StageRoomState,
  clampedDt: number,
  mode: StageAtmosphereMode,
  prefersReducedMotion: boolean,
  audio?: StageAudioFrameInput,
): Pick<
  StageRoomState,
  "nextBeatId" | "shockwaves" | "seamTiles" | "bassEnergy" | "beatPulse"
> {
  if (prefersReducedMotion) {
    return {
      nextBeatId: state.nextBeatId,
      shockwaves: [],
      seamTiles: [],
      bassEnergy: 0,
      beatPulse: 0,
    };
  }

  if (mode === "paused") {
    return {
      nextBeatId: state.nextBeatId,
      shockwaves: state.shockwaves,
      seamTiles: state.seamTiles,
      bassEnergy: state.bassEnergy,
      beatPulse: state.beatPulse,
    };
  }

  const progressStep = clampedDt / SHOCKWAVE_DURATION_SEC;
  const nextShockwaves: FloorShockwave[] = [];
  for (const ring of state.shockwaves) {
    const nextProgress = ring.progress + progressStep;
    if (nextProgress < 1) {
      nextShockwaves.push({ ...ring, progress: nextProgress });
    }
  }

  const tileMap = new Map<number, FloorSeamTile>();
  for (const tile of state.seamTiles) {
    const decayed = tile.intensity - clampedDt * SEAM_TILE_DECAY_RATE;
    if (decayed > 0.02) {
      tileMap.set(tile.columnOffset, { ...tile, intensity: decayed });
    }
  }

  let nextBeatId = state.nextBeatId;
  if (mode === "playing" && audio?.beatDetected) {
    const variant: StageAccentVariant =
      nextBeatId % 2 === 0 ? "cyan" : "magenta";
    const beatIntensity = Math.min(1, Math.max(0.3, audio.beatIntensity));

    nextShockwaves.push({
      id: nextBeatId,
      progress: 0,
      intensity: beatIntensity,
      variant,
    });
    if (nextShockwaves.length > MAX_ACTIVE_SHOCKWAVES) {
      nextShockwaves.splice(0, nextShockwaves.length - MAX_ACTIVE_SHOCKWAVES);
    }

    const pattern = SEAM_TILE_PATTERNS[nextBeatId % SEAM_TILE_PATTERNS.length];
    for (let i = 0; i < pattern.length; i++) {
      const col = pattern[i];
      tileMap.set(col, {
        columnOffset: col,
        intensity: Math.min(1, 0.65 + beatIntensity * 0.35),
        variant: (nextBeatId + i) % 2 === 0 ? "cyan" : "magenta",
      });
    }

    nextBeatId += 1;
  }

  const decay = Math.exp(-6 * clampedDt);
  const bassEnergy =
    mode === "playing" && audio ? audio.bass : state.bassEnergy * decay;
  const beatPulse =
    mode === "playing" && audio ? audio.beatPulse : state.beatPulse * decay;

  return {
    nextBeatId,
    shockwaves: nextShockwaves,
    seamTiles: Array.from(tileMap.values()),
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
  const cosmicSky = stepCosmicSkyState(state.cosmicSky, {
    dtSec: clampedDt,
    mode,
    prefersReducedMotion,
    midEnergy: mode === "playing" && audio ? (audio.mid ?? 0) : 0,
    highEnergy: mode === "playing" && audio ? (audio.high ?? 0) : 0,
  });

  return {
    mode,
    prefersReducedMotion,
    elapsedSec,
    ...effects,
    cosmicSky,
    ...resolveAtmosphereIntensities(
      mode,
      elapsedSec,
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

function drawStageWall(
  ctx: StageRoomCanvas2DContext,
  geometry: StageRoomGeometry,
  state: StageRoomState,
): void {
  const { width, seamY, vanishingX } = geometry;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, width, seamY);
  ctx.clip();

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
  horizonGlow.addColorStop(0, rgba(VIOLET_RGB, 0.2 * state.seamGlow));
  horizonGlow.addColorStop(0.45, rgba(INDIGO_RGB, 0.22 * state.seamGlow));
  horizonGlow.addColorStop(1, "rgba(5, 6, 20, 0)");
  ctx.fillStyle = horizonGlow;
  ctx.fillRect(0, 0, width, seamY);

  renderCosmicStageWall({
    ctx,
    width,
    wallHeight: seamY,
    elapsedSec: state.elapsedSec,
    skyState: state.cosmicSky,
    mode: state.mode,
    prefersReducedMotion: state.prefersReducedMotion,
  });

  ctx.restore();
}

function drawStageLightingWashes(
  ctx: StageRoomCanvas2DContext,
  geometry: StageRoomGeometry,
  state: StageRoomState,
): void {
  const { width, height, seamY } = geometry;
  const intensity = state.lightingOpacity;

  for (const corner of STAGE_LIGHT_CORNERS) {
    const originX = width * corner.originXRatio;
    const targetX = width * corner.targetXRatio;
    const topHalf = width * 0.1;
    const bottomHalf = width * corner.beamHalfSpanRatio;

    const beamGrad = ctx.createLinearGradient(originX, 0, targetX, seamY);
    beamGrad.addColorStop(0, rgba(corner.color, 0.15 * intensity));
    beamGrad.addColorStop(0.5, rgba(corner.color, 0.055 * intensity));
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
    cornerWash.addColorStop(0, rgba(corner.color, 0.11 * intensity));
    cornerWash.addColorStop(1, rgba(corner.color, 0));
    ctx.fillStyle = cornerWash;
    ctx.fillRect(0, 0, width, seamY);
  }
}

function drawSeamAdjacentTiles(
  ctx: StageRoomCanvas2DContext,
  geometry: StageRoomGeometry,
  grid: StageFloorGrid,
  seamTiles: readonly FloorSeamTile[],
): void {
  if (seamTiles.length === 0 || grid.depthLines.length === 0) return;

  const { seamY, height } = geometry;
  const targetRowY = grid.depthLines[0].y;
  const rowFraction = (targetRowY - seamY) / Math.max(1, height - seamY);
  const centerIndex = Math.floor(grid.radialLines.length / 2);

  for (const tile of seamTiles) {
    const leftIndex = centerIndex + tile.columnOffset;
    const rightIndex = leftIndex + 1;
    const leftRay = grid.radialLines[leftIndex];
    const rightRay = grid.radialLines[rightIndex];
    if (!leftRay || !rightRay) continue;

    const leftBottomX = leftRay.x1 + (leftRay.x2 - leftRay.x1) * rowFraction;
    const rightBottomX =
      rightRay.x1 + (rightRay.x2 - rightRay.x1) * rowFraction;
    const color = tile.variant === "cyan" ? CYAN_RGB : MAGENTA_RGB;

    ctx.beginPath();
    ctx.moveTo(leftRay.x1, seamY);
    ctx.lineTo(rightRay.x1, seamY);
    ctx.lineTo(rightBottomX, targetRowY);
    ctx.lineTo(leftBottomX, targetRowY);
    ctx.closePath();
    ctx.fillStyle = rgba(color, 0.34 * tile.intensity);
    ctx.fill();
  }
}

function drawFloorShockwaves(
  ctx: StageRoomCanvas2DContext,
  geometry: StageRoomGeometry,
  shockwaves: readonly FloorShockwave[],
): void {
  if (shockwaves.length === 0) return;

  const { width, seamY, floorHeight, vanishingX } = geometry;
  const originY = seamY + floorHeight * 0.22;

  for (const wave of shockwaves) {
    const eased = 1 - (1 - wave.progress) * (1 - wave.progress);
    const fade = (1 - wave.progress) * wave.intensity;
    const radiusX = width * (0.055 + 0.56 * eased);
    const radiusY = floorHeight * (0.025 + 0.48 * eased);
    const color = wave.variant === "cyan" ? CYAN_RGB : MAGENTA_RGB;

    ctx.beginPath();
    ctx.lineWidth = Math.max(1.25, 3.2 * (1 - wave.progress * 0.65));
    ctx.strokeStyle = rgba(color, 0.58 * fade);
    ctx.ellipse(vanishingX, originY, radiusX, radiusY, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.lineWidth = Math.max(2.5, 6.5 * (1 - wave.progress * 0.5));
    ctx.strokeStyle = rgba(color, 0.16 * fade);
    ctx.ellipse(vanishingX, originY, radiusX, radiusY, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawStageFloor(
  ctx: StageRoomCanvas2DContext,
  geometry: StageRoomGeometry,
  state: StageRoomState,
): void {
  const { width, height, seamY, floorHeight, vanishingX, cueFadeTopY } =
    geometry;
  const grid = projectFloorGrid(geometry);

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, seamY, width, floorHeight);
  ctx.clip();

  const floorGrad = ctx.createLinearGradient(0, seamY, 0, height);
  floorGrad.addColorStop(0, "#0c0a26");
  floorGrad.addColorStop(0.45, "#08071b");
  floorGrad.addColorStop(1, "#04040e");
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, seamY, width, floorHeight);

  // Glossy Stage Wall sky/aurora reflection washes near the rear corner seam
  const auroraReflectStrength =
    (0.75 + state.cosmicSky.auroraSwell * 0.55) * state.seamGlow;
  const reflectionSources: readonly {
    x: number;
    color: RgbColor;
    alpha: number;
  }[] = [
    { x: vanishingX * 0.65, color: CYAN_RGB, alpha: 0.12 },
    { x: width * STAGE_MOON_X_NORM, color: MAGENTA_RGB, alpha: 0.1 },
  ];
  for (const src of reflectionSources) {
    const reflectRadius = Math.max(width * 0.34, floorHeight * 1.1);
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

  // Subtle Stage Lighting floor pools framing the Main Stage
  const poolCenterY = seamY + floorHeight * 0.25;
  for (const corner of STAGE_LIGHT_CORNERS) {
    const poolX = width * corner.targetXRatio;
    const poolRadius = Math.max(width * 0.28, floorHeight * 0.9);
    const poolGrad = ctx.createRadialGradient(
      poolX,
      poolCenterY,
      0,
      poolX,
      poolCenterY,
      poolRadius,
    );
    poolGrad.addColorStop(0, rgba(corner.color, 0.13 * state.lightingOpacity));
    poolGrad.addColorStop(1, rgba(corner.color, 0));
    ctx.fillStyle = poolGrad;
    ctx.fillRect(0, seamY, width, floorHeight);
  }

  // Sparse beat-illuminated floor cells along the rear corner seam
  drawSeamAdjacentTiles(ctx, geometry, grid, state.seamTiles);

  // Anchored perspective radial grid lines
  ctx.lineWidth = 1;
  for (const ray of grid.radialLines) {
    ctx.beginPath();
    ctx.strokeStyle = rgba(CYAN_RGB, ray.alpha * state.gridOpacity * 0.44);
    ctx.moveTo(ray.x1, ray.y1);
    ctx.lineTo(ray.x2, ray.y2);
    ctx.stroke();
  }

  // Anchored perspective depth grid lines
  for (const depthLine of grid.depthLines) {
    ctx.beginPath();
    ctx.strokeStyle = rgba(
      MAGENTA_RGB,
      depthLine.alpha * state.gridOpacity * 0.42,
    );
    ctx.moveTo(0, depthLine.y);
    ctx.lineTo(width, depthLine.y);
    ctx.stroke();
  }

  // Expanding perspective shockwave rings emitted on bass beat hits
  drawFloorShockwaves(ctx, geometry, state.shockwaves);

  // Dark fade beneath the Cue Lane zone to keep Key Pose Cues legible
  const cueFadeHeight = height - cueFadeTopY;
  if (cueFadeHeight > 0) {
    const cueFade = ctx.createLinearGradient(0, cueFadeTopY, 0, height);
    cueFade.addColorStop(0, "rgba(4, 4, 12, 0)");
    cueFade.addColorStop(0.45, "rgba(4, 4, 12, 0.72)");
    cueFade.addColorStop(1, "rgba(3, 3, 10, 0.94)");
    ctx.fillStyle = cueFade;
    ctx.fillRect(0, cueFadeTopY, width, cueFadeHeight);
  }

  ctx.restore();
}

function drawWallFloorSeam(
  ctx: StageRoomCanvas2DContext,
  geometry: StageRoomGeometry,
  state: StageRoomState,
): void {
  const { width, seamY } = geometry;
  const glow = state.seamGlow;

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
  drawStageLightingWashes(ctx, geometry, state);
  drawStageFloor(ctx, geometry, state);
  drawWallFloorSeam(ctx, geometry, state);
  ctx.restore();
}
