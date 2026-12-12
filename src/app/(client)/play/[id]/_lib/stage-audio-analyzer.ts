import type { StageAtmosphereMode } from "./stage-room-scene";

export const DEFAULT_FFT_SAMPLE_RATE = 44100;
export const DEFAULT_ANALYSER_FFT_SIZE = 1024;
export const DEFAULT_SPECTRUM_COLUMN_COUNT = 24;
export const BEAT_REFRACTORY_SEC = 0.22;
export const MIN_BEAT_BASS_ENERGY = 0.16;

const BASS_RANGE_HZ: readonly [number, number] = [20, 250];
const MID_RANGE_HZ: readonly [number, number] = [250, 2500];
const HIGH_RANGE_HZ: readonly [number, number] = [2500, 12000];
const SPECTRUM_MIN_HZ = 35;
const SPECTRUM_MAX_HZ = 7200;

const MAX_ANALYZER_DT_SEC = 0.1;

export interface AudioFrequencyBands {
  bass: number;
  mid: number;
  high: number;
}

export interface StageAudioAnalyzerState extends AudioFrequencyBands {
  bassBaseline: number;
  beatCooldownSec: number;
  beatPulse: number;
  beatDetected: boolean;
  beatIntensity: number;
  spectrumColumns: readonly number[];
}

export interface AnalyzeAudioFrameInput {
  bins: Uint8Array;
  dtSec: number;
  sampleRate?: number;
  mode: StageAtmosphereMode;
  spectrumColumnCount?: number;
}

interface BandIndexRange {
  start: number;
  end: number;
}

interface CachedBandRanges {
  bass: BandIndexRange;
  mid: BandIndexRange;
  high: BandIndexRange;
}

interface SpectrumColumnRange {
  start: number;
  end: number;
  fallbackBin: number;
}

const bandRangeCache = new Map<string, CachedBandRanges>();
const spectrumRangeCache = new Map<string, readonly SpectrumColumnRange[]>();
const MAX_ANALYZER_CACHE_ENTRIES = 16;

function findBandIndexRange(
  binCount: number,
  hzPerBin: number,
  [minHz, maxHz]: readonly [number, number],
): BandIndexRange {
  let start = -1;
  let end = 0;

  // Skip DC bin 0 so low-frequency offset does not bias bass energy
  for (let i = 1; i < binCount; i++) {
    const centerHz = (i + 0.5) * hzPerBin;
    if (centerHz >= minHz && centerHz < maxHz) {
      if (start === -1) start = i;
      end = i + 1;
    } else if (start !== -1) {
      break;
    }
  }

  return start === -1 ? { start: 0, end: 0 } : { start, end };
}

function getCachedBandRanges(
  binCount: number,
  sampleRate: number,
): CachedBandRanges {
  const key = `${binCount}:${sampleRate}`;
  const cached = bandRangeCache.get(key);
  if (cached) return cached;

  const hzPerBin = (sampleRate * 0.5) / binCount;
  const ranges: CachedBandRanges = {
    bass: findBandIndexRange(binCount, hzPerBin, BASS_RANGE_HZ),
    mid: findBandIndexRange(binCount, hzPerBin, MID_RANGE_HZ),
    high: findBandIndexRange(binCount, hzPerBin, HIGH_RANGE_HZ),
  };

  if (bandRangeCache.size >= MAX_ANALYZER_CACHE_ENTRIES) {
    const oldestKey = bandRangeCache.keys().next().value;
    if (oldestKey !== undefined) bandRangeCache.delete(oldestKey);
  }
  bandRangeCache.set(key, ranges);
  return ranges;
}

function getCachedSpectrumRanges(
  binCount: number,
  columnCount: number,
  sampleRate: number,
): readonly SpectrumColumnRange[] {
  const key = `${binCount}:${columnCount}:${sampleRate}`;
  const cached = spectrumRangeCache.get(key);
  if (cached) return cached;

  const nyquist = sampleRate * 0.5;
  const hzPerBin = nyquist / binCount;
  const maxHz = Math.min(SPECTRUM_MAX_HZ, nyquist);
  const ratio = maxHz / SPECTRUM_MIN_HZ;
  const ranges: SpectrumColumnRange[] = new Array(columnCount);

  for (let col = 0; col < columnCount; col++) {
    const f0 = SPECTRUM_MIN_HZ * ratio ** (col / columnCount);
    const f1 = SPECTRUM_MIN_HZ * ratio ** ((col + 1) / columnCount);
    const range = findBandIndexRange(binCount, hzPerBin, [f0, f1]);
    const fallbackBin = Math.max(
      1,
      Math.min(binCount - 1, Math.round((0.5 * (f0 + f1)) / hzPerBin)),
    );
    ranges[col] = {
      start: range.start,
      end: range.end,
      fallbackBin,
    };
  }

  if (spectrumRangeCache.size >= MAX_ANALYZER_CACHE_ENTRIES) {
    const oldestKey = spectrumRangeCache.keys().next().value;
    if (oldestKey !== undefined) spectrumRangeCache.delete(oldestKey);
  }
  spectrumRangeCache.set(key, ranges);
  return ranges;
}

function sumBandRange(bins: Uint8Array, range: BandIndexRange): number {
  const count = range.end - range.start;
  if (count <= 0) return 0;

  let sum = 0;
  for (let i = range.start; i < range.end; i++) {
    sum += bins[i];
  }
  return sum / (count * 255);
}

/**
 * Extracts normalized `[0, 1]` `bass`, `mid`, and `high` energy bands from
 * byte FFT frequency magnitudes.
 */
export function extractFrequencyBands(
  bins: Uint8Array,
  sampleRate = DEFAULT_FFT_SAMPLE_RATE,
): AudioFrequencyBands {
  if (bins.length === 0 || !Number.isFinite(sampleRate) || sampleRate <= 0) {
    return { bass: 0, mid: 0, high: 0 };
  }

  const ranges = getCachedBandRanges(bins.length, sampleRate);
  return {
    bass: sumBandRange(bins, ranges.bass),
    mid: sumBandRange(bins, ranges.mid),
    high: sumBandRange(bins, ranges.high),
  };
}

/**
 * Maps raw FFT byte magnitudes into `columnCount` logarithmically spaced
 * normalized `[0, 1]` spectrum bars for the Stage Floor grid equalizer.
 */
export function extractSpectrumColumns(
  bins: Uint8Array,
  columnCount: number,
  sampleRate = DEFAULT_FFT_SAMPLE_RATE,
): number[] {
  const safeCols = Math.max(0, Math.floor(columnCount));
  if (safeCols === 0) return [];
  if (bins.length < 2 || !Number.isFinite(sampleRate) || sampleRate <= 0) {
    return new Array<number>(safeCols).fill(0);
  }

  const ranges = getCachedSpectrumRanges(bins.length, safeCols, sampleRate);
  const result = new Array<number>(safeCols);

  for (let col = 0; col < safeCols; col++) {
    const range = ranges[col];
    const count = range.end - range.start;
    if (count > 0) {
      let sum = 0;
      for (let i = range.start; i < range.end; i++) {
        sum += bins[i];
      }
      result[col] = sum / (count * 255);
    } else {
      result[col] = bins[range.fallbackBin] / 255;
    }
  }

  return result;
}

/**
 * Creates the initial rolling audio analyzer state.
 */
export function createStageAudioAnalyzerState(
  spectrumColumnCount = DEFAULT_SPECTRUM_COLUMN_COUNT,
): StageAudioAnalyzerState {
  return {
    bass: 0,
    mid: 0,
    high: 0,
    bassBaseline: 0,
    beatCooldownSec: 0,
    beatPulse: 0,
    beatDetected: false,
    beatIntensity: 0,
    spectrumColumns: new Array<number>(Math.max(0, spectrumColumnCount)).fill(
      0,
    ),
  };
}

function clampDt(dtSec: number): number {
  return Number.isFinite(dtSec) && dtSec > 0
    ? Math.min(dtSec, MAX_ANALYZER_DT_SEC)
    : 0;
}

function smoothToward(
  current: number,
  target: number,
  dtSec: number,
  attackRate: number,
  decayRate: number,
): number {
  if (dtSec <= 0) return current;
  const rate = target >= current ? attackRate : decayRate;
  const alpha = 1 - Math.exp(-rate * dtSec);
  return current + (target - current) * alpha;
}

function smoothColumns(
  previous: readonly number[],
  target: readonly number[],
  dtSec: number,
): number[] {
  const count = target.length;
  const next = new Array<number>(count);
  for (let i = 0; i < count; i++) {
    const prev = i < previous.length ? previous[i] : 0;
    next[i] = smoothToward(prev, target[i], dtSec, 34, 9.5);
  }
  return next;
}

/**
 * Advances audio band smoothing, spectrum column levels, adaptive rolling bass
 * baseline tracking, and refractory beat-onset detection for one frame.
 */
export function analyzeAudioFrame(
  state: StageAudioAnalyzerState,
  input: AnalyzeAudioFrameInput,
): StageAudioAnalyzerState {
  const previousColumns = Array.isArray(state.spectrumColumns)
    ? state.spectrumColumns
    : [];
  const {
    bins,
    sampleRate = DEFAULT_FFT_SAMPLE_RATE,
    mode,
    spectrumColumnCount = previousColumns.length ||
      DEFAULT_SPECTRUM_COLUMN_COUNT,
  } = input;
  const dt = clampDt(input.dtSec);

  if (mode === "paused" || dt <= 0) {
    return {
      ...state,
      beatDetected: false,
      spectrumColumns: previousColumns,
    };
  }

  if (mode === "idle") {
    const decayFactor = Math.exp(-6 * dt);
    const colDecay = Math.exp(-8 * dt);
    let hasNonZeroCol = false;
    for (let i = 0; i < previousColumns.length; i++) {
      if (previousColumns[i] !== 0) {
        hasNonZeroCol = true;
        break;
      }
    }
    const decayedCols = hasNonZeroCol
      ? previousColumns.map((val) => {
          const next = val * colDecay;
          return next < 0.004 ? 0 : next;
        })
      : previousColumns;
    return {
      bass: state.bass * decayFactor,
      mid: state.mid * decayFactor,
      high: state.high * decayFactor,
      bassBaseline: state.bassBaseline * decayFactor,
      beatCooldownSec: Math.max(0, state.beatCooldownSec - dt),
      beatPulse: state.beatPulse * Math.exp(-5.5 * dt),
      beatDetected: false,
      beatIntensity: 0,
      spectrumColumns: decayedCols,
    };
  }

  const raw = extractFrequencyBands(bins, sampleRate);
  const rawColumns = extractSpectrumColumns(
    bins,
    spectrumColumnCount,
    sampleRate,
  );
  const nextCooldown = Math.max(0, state.beatCooldownSec - dt);
  const adaptiveThreshold = Math.max(
    MIN_BEAT_BASS_ENERGY,
    state.bassBaseline * 1.28 + 0.055,
  );
  const beatDetected = nextCooldown <= 0 && raw.bass > adaptiveThreshold;

  const beatExcess = beatDetected
    ? Math.min(1, (raw.bass - adaptiveThreshold) / 0.32)
    : 0;
  const beatIntensity = beatDetected ? 0.4 + 0.6 * beatExcess : 0;

  // Adapt rolling baseline slowly enough that sudden kicks exceed it, while sustained bass catches up
  const baselineAlpha = 1 - Math.exp(-2.2 * dt);
  const nextBaseline =
    state.bassBaseline + (raw.bass - state.bassBaseline) * baselineAlpha;

  const bass = smoothToward(state.bass, raw.bass, dt, 28, 9);
  const mid = smoothToward(state.mid, raw.mid, dt, 20, 8);
  const high = smoothToward(state.high, raw.high, dt, 22, 10);
  const decayedPulse = state.beatPulse * Math.exp(-5.2 * dt);
  const beatPulse = beatDetected
    ? Math.max(decayedPulse, beatIntensity)
    : decayedPulse;

  return {
    bass,
    mid,
    high,
    bassBaseline: nextBaseline,
    beatCooldownSec: beatDetected ? BEAT_REFRACTORY_SEC : nextCooldown,
    beatPulse,
    beatDetected,
    beatIntensity,
    spectrumColumns: smoothColumns(previousColumns, rawColumns, dt),
  };
}
