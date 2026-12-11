export type StageAtmosphereMode = "idle" | "playing" | "paused";

export type RgbColor = readonly [number, number, number];

export const CYAN_RGB: RgbColor = [34, 211, 238];
export const CYAN_CORE_RGB: RgbColor = [165, 243, 252];
export const MAGENTA_RGB: RgbColor = [217, 70, 239];
export const MAGENTA_CORE_RGB: RgbColor = [232, 121, 249];
export const VIOLET_RGB: RgbColor = [139, 92, 246];
export const INDIGO_RGB: RgbColor = [30, 27, 75];
const STAR_WHITE_RGB: RgbColor = [241, 245, 249];

export const MAX_FRAME_DELTA_SEC = 0.1;
export const STAGE_MOON_X_NORM = 0.77;
export const STAGE_MOON_Y_NORM = 0.42;
export const SHOOTING_STAR_MIN_INTERVAL_SEC = 4.2;
export const SHOOTING_STAR_DURATION_SEC = 0.65;
export const MAX_ACTIVE_SHOOTING_STARS = 2;

const TWO_PI = Math.PI * 2;
const SKY_STAR_COUNT = 78;

export function rgba([r, g, b]: RgbColor, alpha: number): string {
  return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
}

export interface SkyStar {
  x: number;
  y: number;
  radius: number;
  baseAlpha: number;
  twinkleSpeed: number;
  twinklePhase: number;
  color: RgbColor;
}

export interface ConstellationLink {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  alpha: number;
}

export interface EclipsedMoon {
  x: number;
  y: number;
  radius: number;
}

export interface CosmicSkyLayout {
  stars: readonly SkyStar[];
  constellations: readonly ConstellationLink[];
  moon: EclipsedMoon;
}

export interface ShootingStar {
  id: number;
  startXNorm: number;
  startYNorm: number;
  endXNorm: number;
  endYNorm: number;
  progress: number;
}

export interface CosmicSkyState {
  auroraSwell: number;
  starShimmer: number;
  shootingStarCooldownSec: number;
  nextShootingStarId: number;
  shootingStars: readonly ShootingStar[];
}

export interface StepCosmicSkyInput {
  dtSec: number;
  mode: StageAtmosphereMode;
  prefersReducedMotion: boolean;
  midEnergy: number;
  highEnergy: number;
}

export interface CosmicSkyCanvas2DContext {
  fillStyle: string | CanvasGradient | CanvasPattern;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  lineWidth: number;
  save(): void;
  restore(): void;
  beginPath(): void;
  clip(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  closePath(): void;
  stroke(): void;
  fill(): void;
  arc(
    x: number,
    y: number,
    radius: number,
    startAngle: number,
    endAngle: number,
  ): void;
  ellipse(
    x: number,
    y: number,
    radiusX: number,
    radiusY: number,
    rotation: number,
    startAngle: number,
    endAngle: number,
  ): void;
  createLinearGradient(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
  ): CanvasGradient;
  createRadialGradient(
    x0: number,
    y0: number,
    r0: number,
    x1: number,
    y1: number,
    r1: number,
  ): CanvasGradient;
}

export interface RenderCosmicStageWallInput {
  ctx: CosmicSkyCanvas2DContext;
  width: number;
  wallHeight: number;
  elapsedSec: number;
  skyState: CosmicSkyState;
  mode: StageAtmosphereMode;
  prefersReducedMotion: boolean;
}

interface StarBlueprint {
  xNorm: number;
  yNorm: number;
  radius: number;
  baseAlpha: number;
  twinkleSpeed: number;
  twinklePhase: number;
  color: SkyColorRgb;
}

type SkyColorRgb = RgbColor;

interface NormalizedSkyPoint {
  xNorm: number;
  yNorm: number;
}

interface ConstellationEdge {
  from: number;
  to: number;
}

interface ConstellationAnchorGroup {
  points: readonly NormalizedSkyPoint[];
  edges: readonly ConstellationEdge[];
}

const CONSTELLATION_GROUPS: readonly ConstellationAnchorGroup[] = [
  {
    // Left observatory diamond-dipper clear of Camera Monitor
    points: [
      { xNorm: 0.09, yNorm: 0.38 },
      { xNorm: 0.14, yNorm: 0.45 },
      { xNorm: 0.21, yNorm: 0.41 },
      { xNorm: 0.25, yNorm: 0.5 },
      { xNorm: 0.18, yNorm: 0.56 },
    ],
    edges: [
      { from: 0, to: 1 },
      { from: 1, to: 2 },
      { from: 2, to: 3 },
      { from: 3, to: 4 },
      { from: 4, to: 1 },
    ],
  },
  {
    // High upper arch strictly below PlayHud and above the Main Stage silhouette
    points: [
      { xNorm: 0.37, yNorm: 0.14 },
      { xNorm: 0.44, yNorm: 0.18 },
      { xNorm: 0.52, yNorm: 0.15 },
      { xNorm: 0.6, yNorm: 0.19 },
    ],
    edges: [
      { from: 0, to: 1 },
      { from: 1, to: 2 },
      { from: 2, to: 3 },
    ],
  },
  {
    // Right flank observatory triangle below telemetry and moon
    points: [
      { xNorm: 0.72, yNorm: 0.6 },
      { xNorm: 0.81, yNorm: 0.67 },
      { xNorm: 0.89, yNorm: 0.58 },
      { xNorm: 0.86, yNorm: 0.74 },
    ],
    edges: [
      { from: 0, to: 1 },
      { from: 1, to: 2 },
      { from: 1, to: 3 },
    ],
  },
];

interface ShootingStarPath {
  startXNorm: number;
  startYNorm: number;
  endXNorm: number;
  endYNorm: number;
}

// Positioned in clear flank sky corridors outside PlayHud, Camera Monitor,
// Pose Judgment pop-ups, and the central Main Stage silhouette.
const SHOOTING_STAR_PATHS: readonly ShootingStarPath[] = [
  { startXNorm: 0.33, startYNorm: 0.13, endXNorm: 0.2, endYNorm: 0.28 },
  { startXNorm: 0.96, startYNorm: 0.21, endXNorm: 0.85, endYNorm: 0.35 },
  { startXNorm: 0.3, startYNorm: 0.19, endXNorm: 0.19, endYNorm: 0.34 },
  { startXNorm: 0.94, startYNorm: 0.25, endXNorm: 0.84, endYNorm: 0.38 },
];

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildStarBlueprints(): readonly StarBlueprint[] {
  const rng = createSeededRng(0x5a7c0519);
  const stars: StarBlueprint[] = [];

  for (let i = 0; i < SKY_STAR_COUNT; i++) {
    const xNorm = 0.02 + rng() * 0.96;
    const yNorm = 0.04 + rng() * 0.86;
    const tierRoll = rng();
    const tier = tierRoll < 0.5 ? 0 : tierRoll < 0.84 ? 1 : 2;
    const inCenterZone = xNorm > 0.34 && xNorm < 0.66 && yNorm > 0.24;

    const baseRadius = tier === 0 ? 0.75 : tier === 1 ? 1.15 : 1.65;
    const baseAlphaRaw =
      (tier === 0 ? 0.32 : tier === 1 ? 0.56 : 0.82) * (0.8 + rng() * 0.25);
    const baseAlpha = inCenterZone ? baseAlphaRaw * 0.36 : baseAlphaRaw;
    const colorRoll = rng();
    const color =
      colorRoll < 0.62
        ? STAR_WHITE_RGB
        : colorRoll < 0.86
          ? CYAN_CORE_RGB
          : MAGENTA_RGB;

    stars.push({
      xNorm,
      yNorm,
      radius: baseRadius * (0.85 + rng() * 0.3),
      baseAlpha: Math.min(1, baseAlpha),
      twinkleSpeed: 1.2 + rng() * 2.4,
      twinklePhase: rng() * TWO_PI,
      color,
    });
  }

  for (const group of CONSTELLATION_GROUPS) {
    for (const point of group.points) {
      stars.push({
        xNorm: point.xNorm,
        yNorm: point.yNorm,
        radius: 1.65,
        baseAlpha: 0.78,
        twinkleSpeed: 1.5,
        twinklePhase: point.xNorm * 5,
        color: CYAN_CORE_RGB,
      });
    }
  }

  return stars;
}

const STAR_BLUEPRINTS = buildStarBlueprints();

/**
 * Generates deterministic star positions, faint geometric constellation links,
 * and an off-center eclipsed/ringed crescent moon within the Stage Wall bounds.
 */
export function computeCosmicSkyLayout(
  width: number,
  wallHeight: number,
): CosmicSkyLayout {
  if (width <= 0 || wallHeight <= 0) {
    return {
      stars: [],
      constellations: [],
      moon: { x: 0, y: 0, radius: 0 },
    };
  }

  const stars: SkyStar[] = STAR_BLUEPRINTS.map((bp) => ({
    x: bp.xNorm * width,
    y: bp.yNorm * wallHeight,
    radius: bp.radius,
    baseAlpha: bp.baseAlpha,
    twinkleSpeed: bp.twinkleSpeed,
    twinklePhase: bp.twinklePhase,
    color: bp.color,
  }));

  const constellations: ConstellationLink[] = [];
  for (const group of CONSTELLATION_GROUPS) {
    for (const edge of group.edges) {
      const a = group.points[edge.from];
      const b = group.points[edge.to];
      if (!a || !b) continue;
      constellations.push({
        x1: a.xNorm * width,
        y1: a.yNorm * wallHeight,
        x2: b.xNorm * width,
        y2: b.yNorm * wallHeight,
        alpha: 0.16,
      });
    }
  }

  const moonRadius = Math.max(
    16,
    Math.min(34, Math.min(width, wallHeight) * 0.052),
  );

  return {
    stars,
    constellations,
    moon: {
      x: width * STAGE_MOON_X_NORM,
      y: wallHeight * STAGE_MOON_Y_NORM,
      radius: moonRadius,
    },
  };
}

/**
 * Creates initial state for cosmic sky aurora swell, star shimmer, and shooting stars.
 */
export function createCosmicSkyState(): CosmicSkyState {
  return {
    auroraSwell: 0,
    starShimmer: 0,
    shootingStarCooldownSec: 1.8,
    nextShootingStarId: 0,
    shootingStars: [],
  };
}

/**
 * Updates aurora swell, high-band star shimmer, and sparse diagonal shooting stars.
 * Freezes cleanly in `paused` mode and renders statically under `prefers-reduced-motion`.
 */
export function stepCosmicSkyState(
  state: CosmicSkyState,
  input: StepCosmicSkyInput,
): CosmicSkyState {
  const { dtSec, mode, prefersReducedMotion, midEnergy, highEnergy } = input;
  const clampedDt =
    Number.isFinite(dtSec) && dtSec > 0
      ? Math.min(dtSec, MAX_FRAME_DELTA_SEC)
      : 0;

  if (prefersReducedMotion) {
    return {
      auroraSwell: 0,
      starShimmer: 0,
      shootingStarCooldownSec: SHOOTING_STAR_MIN_INTERVAL_SEC,
      nextShootingStarId: state.nextShootingStarId,
      shootingStars: [],
    };
  }

  if (mode === "paused" || clampedDt <= 0) {
    return state;
  }

  const targetAurora =
    mode === "playing" ? Math.min(1, Math.max(0, midEnergy)) : 0.12;
  const targetShimmer =
    mode === "playing" ? Math.min(1, Math.max(0, highEnergy)) : 0.1;
  const auroraRate = targetAurora >= state.auroraSwell ? 12 : 6;
  const shimmerRate = targetShimmer >= state.starShimmer ? 14 : 7;

  const auroraSwell =
    state.auroraSwell +
    (targetAurora - state.auroraSwell) *
      (1 - Math.exp(-auroraRate * clampedDt));
  const starShimmer =
    state.starShimmer +
    (targetShimmer - state.starShimmer) *
      (1 - Math.exp(-shimmerRate * clampedDt));

  const nextStars: ShootingStar[] = [];
  for (const star of state.shootingStars) {
    const nextProgress = star.progress + clampedDt / SHOOTING_STAR_DURATION_SEC;
    if (nextProgress < 1) {
      nextStars.push({ ...star, progress: nextProgress });
    }
  }

  let cooldown = Math.max(0, state.shootingStarCooldownSec - clampedDt);
  let nextId = state.nextShootingStarId;

  if (
    mode === "playing" &&
    cooldown <= 0 &&
    nextStars.length < MAX_ACTIVE_SHOOTING_STARS
  ) {
    const path = SHOOTING_STAR_PATHS[nextId % SHOOTING_STAR_PATHS.length];
    nextStars.push({
      id: nextId,
      startXNorm: path.startXNorm,
      startYNorm: path.startYNorm,
      endXNorm: path.endXNorm,
      endYNorm: path.endYNorm,
      progress: 0,
    });
    nextId += 1;
    cooldown = SHOOTING_STAR_MIN_INTERVAL_SEC + (nextId % 3) * 1.1;
  }

  return {
    auroraSwell,
    starShimmer,
    shootingStarCooldownSec: cooldown,
    nextShootingStarId: nextId,
    shootingStars: nextStars,
  };
}

interface AuroraBandSpec {
  baseYRatio: number;
  amplitudeRatio: number;
  thicknessRatio: number;
  waveCycles: number;
  driftSpeed: number;
  phaseOffset: number;
  color: RgbColor;
  baseAlpha: number;
}

const AURORA_BANDS: readonly AuroraBandSpec[] = [
  {
    baseYRatio: 0.28,
    amplitudeRatio: 0.055,
    thicknessRatio: 0.15,
    waveCycles: 2.2,
    driftSpeed: 0.34,
    phaseOffset: 0.4,
    color: CYAN_RGB,
    baseAlpha: 0.12,
  },
  {
    baseYRatio: 0.42,
    amplitudeRatio: 0.048,
    thicknessRatio: 0.14,
    waveCycles: 1.8,
    driftSpeed: -0.24,
    phaseOffset: 2.1,
    color: MAGENTA_RGB,
    baseAlpha: 0.1,
  },
];

function computeAuroraEdgeY(
  band: AuroraBandSpec,
  t: number,
  wallHeight: number,
  drift: number,
  amplitude: number,
  halfThickness: number,
  isBottomEdge: boolean,
): number {
  const centerY = wallHeight * band.baseYRatio;
  // Pinch ribbon thickness near the horizontal center so the Main Stage silhouette stays calm
  const centerCalmScale = 0.42 + 0.58 * Math.abs(t * 2 - 1);
  const phase =
    t * TWO_PI * band.waveCycles +
    drift +
    band.phaseOffset +
    (isBottomEdge ? 0.55 : 0);
  const edgeSign = isBottomEdge ? 0.75 : -0.5;
  return (
    centerY +
    Math.sin(phase) * amplitude +
    halfThickness * centerCalmScale * edgeSign
  );
}

function drawAuroraRibbons({
  ctx,
  width,
  wallHeight,
  elapsedSec,
  skyState,
  mode,
  prefersReducedMotion,
}: RenderCosmicStageWallInput): void {
  const modeScale = mode === "paused" ? 0.55 : mode === "playing" ? 1 : 0.72;
  const swell = prefersReducedMotion ? 0.15 : skyState.auroraSwell;
  const segments = 24;

  for (const band of AURORA_BANDS) {
    const centerY = wallHeight * band.baseYRatio;
    const amplitude = wallHeight * band.amplitudeRatio * (1 + swell * 0.55);
    const halfThickness =
      wallHeight * band.thicknessRatio * (0.85 + swell * 0.5);
    const drift = prefersReducedMotion ? 0 : elapsedSec * band.driftSpeed;
    const peakAlpha = (band.baseAlpha + swell * 0.14) * modeScale;

    const grad = ctx.createLinearGradient(
      0,
      centerY - halfThickness - amplitude,
      0,
      centerY + halfThickness + amplitude,
    );
    grad.addColorStop(0, rgba(band.color, 0));
    grad.addColorStop(0.5, rgba(band.color, peakAlpha));
    grad.addColorStop(1, rgba(band.color, 0));

    ctx.beginPath();
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const y = computeAuroraEdgeY(
        band,
        t,
        wallHeight,
        drift,
        amplitude,
        halfThickness,
        false,
      );
      if (i === 0) ctx.moveTo(t * width, y);
      else ctx.lineTo(t * width, y);
    }
    for (let i = segments; i >= 0; i--) {
      const t = i / segments;
      const y = computeAuroraEdgeY(
        band,
        t,
        wallHeight,
        drift,
        amplitude,
        halfThickness,
        true,
      );
      ctx.lineTo(t * width, y);
    }
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
  }
}

function drawEclipsedRingedMoon(
  ctx: CosmicSkyCanvas2DContext,
  moon: EclipsedMoon,
  mode: StageAtmosphereMode,
): void {
  if (moon.radius <= 0) return;

  const dim = mode === "paused" ? 0.62 : 1;
  const r = moon.radius;
  const ringRx = r * 1.92;
  const ringRy = r * 0.44;
  const ringTilt = -0.34;

  // Soft outer corona glow
  const corona = ctx.createRadialGradient(
    moon.x,
    moon.y,
    r * 0.35,
    moon.x,
    moon.y,
    r * 2.8,
  );
  corona.addColorStop(0, rgba(CYAN_RGB, 0.22 * dim));
  corona.addColorStop(0.5, rgba(VIOLET_RGB, 0.1 * dim));
  corona.addColorStop(1, rgba(VIOLET_RGB, 0));
  ctx.fillStyle = corona;
  ctx.beginPath();
  ctx.arc(moon.x, moon.y, r * 2.8, 0, TWO_PI);
  ctx.fill();

  // Rear planetary ring half behind the moon
  ctx.beginPath();
  ctx.lineWidth = 1.25;
  ctx.strokeStyle = rgba(MAGENTA_RGB, 0.28 * dim);
  ctx.ellipse(moon.x, moon.y, ringRx, ringRy, ringTilt, Math.PI, TWO_PI);
  ctx.stroke();

  // Clip moon body and eclipsed shadow disc so the shadow never cuts into the aurora or ring
  ctx.save();
  ctx.beginPath();
  ctx.arc(moon.x, moon.y, r, 0, TWO_PI);
  ctx.clip();

  const moonGrad = ctx.createRadialGradient(
    moon.x + r * 0.35,
    moon.y + r * 0.25,
    r * 0.1,
    moon.x,
    moon.y,
    r,
  );
  moonGrad.addColorStop(0, rgba(CYAN_CORE_RGB, 0.94 * dim));
  moonGrad.addColorStop(0.65, rgba(CYAN_RGB, 0.78 * dim));
  moonGrad.addColorStop(1, rgba(VIOLET_RGB, 0.62 * dim));
  ctx.fillStyle = moonGrad;
  ctx.beginPath();
  ctx.arc(moon.x, moon.y, r, 0, TWO_PI);
  ctx.fill();

  ctx.fillStyle = "#080a20";
  ctx.beginPath();
  ctx.arc(moon.x - r * 0.28, moon.y - r * 0.22, r * 0.93, 0, TWO_PI);
  ctx.fill();
  ctx.restore();

  // Front planetary ring arc crossing the eclipsed crescent
  ctx.beginPath();
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = rgba(CYAN_CORE_RGB, 0.48 * dim);
  ctx.ellipse(moon.x, moon.y, ringRx, ringRy, ringTilt, 0, Math.PI);
  ctx.stroke();
}

function interpolateSegmentPoint(
  streak: ShootingStar,
  progress: number,
  width: number,
  wallHeight: number,
): NormalizedSkyPoint {
  return {
    xNorm:
      (streak.startXNorm + (streak.endXNorm - streak.startXNorm) * progress) *
      width,
    yNorm:
      (streak.startYNorm + (streak.endYNorm - streak.startYNorm) * progress) *
      wallHeight,
  };
}

function drawShootingStars(
  ctx: CosmicSkyCanvas2DContext,
  width: number,
  wallHeight: number,
  shootingStars: readonly ShootingStar[],
): void {
  for (const streak of shootingStars) {
    const head = interpolateSegmentPoint(
      streak,
      streak.progress,
      width,
      wallHeight,
    );
    const tail = interpolateSegmentPoint(
      streak,
      Math.max(0, streak.progress - 0.24),
      width,
      wallHeight,
    );

    const fade = Math.sin(streak.progress * Math.PI);
    const tailGrad = ctx.createLinearGradient(
      tail.xNorm,
      tail.yNorm,
      head.xNorm,
      head.yNorm,
    );
    tailGrad.addColorStop(0, rgba(CYAN_RGB, 0));
    tailGrad.addColorStop(0.65, rgba(CYAN_RGB, 0.48 * fade));
    tailGrad.addColorStop(1, rgba(CYAN_CORE_RGB, 0.95 * fade));

    ctx.beginPath();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = tailGrad;
    ctx.moveTo(tail.xNorm, tail.yNorm);
    ctx.lineTo(head.xNorm, head.yNorm);
    ctx.stroke();

    ctx.beginPath();
    ctx.fillStyle = rgba(STAR_WHITE_RGB, 0.92 * fade);
    ctx.arc(head.xNorm, head.yNorm, 1.8, 0, TWO_PI);
    ctx.fill();
  }
}

/**
 * Renders the Cosmic Synth-Observatory night-sky layers onto the Stage Wall:
 * translucent audio-swelling aurora ribbons, faint constellations, twinkling
 * multi-depth starfield, off-center eclipsed/ringed moon, and shooting stars.
 */
export function renderCosmicStageWall(input: RenderCosmicStageWallInput): void {
  const {
    ctx,
    width,
    wallHeight,
    elapsedSec,
    skyState,
    mode,
    prefersReducedMotion,
  } = input;
  if (width <= 0 || wallHeight <= 0) return;

  const layout = computeCosmicSkyLayout(width, wallHeight);
  const modeDim = mode === "paused" ? 0.6 : 1;

  drawAuroraRibbons(input);

  // Faint geometric constellation links
  ctx.lineWidth = 0.85;
  for (const link of layout.constellations) {
    ctx.beginPath();
    ctx.strokeStyle = rgba(CYAN_RGB, link.alpha * modeDim);
    ctx.moveTo(link.x1, link.y1);
    ctx.lineTo(link.x2, link.y2);
    ctx.stroke();
  }

  // Multi-depth deterministic starfield with subtle high-frequency shimmer
  const shimmerBoost = prefersReducedMotion ? 0 : skyState.starShimmer * 0.28;
  for (const star of layout.stars) {
    const twinkle = prefersReducedMotion
      ? 1
      : 0.74 +
        0.26 * Math.sin(elapsedSec * star.twinkleSpeed + star.twinklePhase);
    const alpha = Math.min(
      1,
      star.baseAlpha * modeDim * twinkle * (1 + shimmerBoost),
    );
    ctx.fillStyle = rgba(star.color, alpha);
    ctx.beginPath();
    ctx.arc(star.x, star.y, star.radius, 0, TWO_PI);
    ctx.fill();
  }

  drawEclipsedRingedMoon(ctx, layout.moon, mode);

  if (!prefersReducedMotion && skyState.shootingStars.length > 0) {
    drawShootingStars(ctx, width, wallHeight, skyState.shootingStars);
  }
}
