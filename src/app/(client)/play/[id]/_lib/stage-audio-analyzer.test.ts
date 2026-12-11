import assert from "node:assert/strict";
import test from "node:test";
import {
  analyzeAudioFrame,
  createStageAudioAnalyzerState,
  extractFrequencyBands,
  extractSpectrumColumns,
} from "./stage-audio-analyzer";

function makeFftBins(
  length: number,
  sampleRate: number,
  fillHz: Array<{ minHz: number; maxHz: number; value: number }>,
): Uint8Array {
  const bins = new Uint8Array(length);
  const nyquist = sampleRate / 2;
  const hzPerBin = nyquist / length;

  for (let i = 0; i < length; i++) {
    const centerHz = (i + 0.5) * hzPerBin;
    for (const band of fillHz) {
      if (centerHz >= band.minHz && centerHz <= band.maxHz) {
        bins[i] = Math.max(bins[i], band.value);
      }
    }
  }
  return bins;
}

test("extractFrequencyBands separates bass, mid, and high energy and handles empty input", () => {
  assert.deepEqual(extractFrequencyBands(new Uint8Array(0), 48000), {
    bass: 0,
    mid: 0,
    high: 0,
  });

  const sampleRate = 48000;
  const binCount = 512;

  const bassOnly = makeFftBins(binCount, sampleRate, [
    { minHz: 40, maxHz: 180, value: 255 },
  ]);
  const bassBands = extractFrequencyBands(bassOnly, sampleRate);
  assert.ok(bassBands.bass > 0.5, `Expected strong bass (${bassBands.bass})`);
  assert.equal(bassBands.mid, 0);
  assert.equal(bassBands.high, 0);

  const midOnly = makeFftBins(binCount, sampleRate, [
    { minHz: 400, maxHz: 1800, value: 204 },
  ]);
  const midBands = extractFrequencyBands(midOnly, sampleRate);
  assert.equal(midBands.bass, 0);
  assert.ok(midBands.mid > 0.4, `Expected strong mid (${midBands.mid})`);
  assert.equal(midBands.high, 0);

  const highOnly = makeFftBins(binCount, sampleRate, [
    { minHz: 4000, maxHz: 10000, value: 255 },
  ]);
  const highBands = extractFrequencyBands(highOnly, sampleRate);
  assert.equal(highBands.bass, 0);
  assert.equal(highBands.mid, 0);
  assert.ok(highBands.high > 0.5, `Expected strong high (${highBands.high})`);
});

test("analyzeAudioFrame detects kick beat onsets, suppresses rapid strobe via cooldown, and adapts to sustained bass", () => {
  const sampleRate = 48000;
  const binCount = 512;
  const silence = new Uint8Array(binCount);
  const kick = makeFftBins(binCount, sampleRate, [
    { minHz: 40, maxHz: 180, value: 220 },
  ]);
  const sustainedBass = makeFftBins(binCount, sampleRate, [
    { minHz: 40, maxHz: 180, value: 180 },
  ]);

  let state = createStageAudioAnalyzerState();

  // Silence produces no beat
  state = analyzeAudioFrame(state, {
    bins: silence,
    dtSec: 0.016,
    sampleRate,
    mode: "playing",
  });
  assert.equal(state.beatDetected, false);
  assert.equal(state.bass, 0);

  // Sudden kick spike over low baseline triggers a beat onset
  state = analyzeAudioFrame(state, {
    bins: kick,
    dtSec: 0.016,
    sampleRate,
    mode: "playing",
  });
  assert.equal(state.beatDetected, true);
  assert.ok(state.beatIntensity > 0.3 && state.beatIntensity <= 1);
  assert.ok(state.beatPulse > 0.5);

  // Immediately following frame inside refractory cooldown must NOT re-trigger
  state = analyzeAudioFrame(state, {
    bins: kick,
    dtSec: 0.016,
    sampleRate,
    mode: "playing",
  });
  assert.equal(state.beatDetected, false);

  // Sustained steady bass raises the rolling baseline so steady bass does not keep strobing after cooldown
  for (let i = 0; i < 60; i++) {
    state = analyzeAudioFrame(state, {
      bins: sustainedBass,
      dtSec: 0.03,
      sampleRate,
      mode: "playing",
    });
  }
  const afterSustained = analyzeAudioFrame(state, {
    bins: sustainedBass,
    dtSec: 0.03,
    sampleRate,
    mode: "playing",
  });
  assert.equal(afterSustained.beatDetected, false);
});

test("analyzeAudioFrame pauses reactivity in paused mode and decays cleanly in idle mode", () => {
  const sampleRate = 48000;
  const kick = makeFftBins(512, sampleRate, [
    { minHz: 40, maxHz: 180, value: 220 },
  ]);

  let state = createStageAudioAnalyzerState();
  state = analyzeAudioFrame(state, {
    bins: kick,
    dtSec: 0.016,
    sampleRate,
    mode: "playing",
  });
  assert.equal(state.beatDetected, true);

  // Paused mode freezes energy levels and suppresses beat triggers
  const paused = analyzeAudioFrame(state, {
    bins: kick,
    dtSec: 0.05,
    sampleRate,
    mode: "paused",
  });
  assert.equal(paused.beatDetected, false);
  assert.equal(paused.bass, state.bass);
  assert.equal(paused.beatPulse, state.beatPulse);

  // Idle mode decays existing pulse without triggering new beats
  const idle = analyzeAudioFrame(state, {
    bins: kick,
    dtSec: 0.08,
    sampleRate,
    mode: "idle",
  });
  assert.equal(idle.beatDetected, false);
  assert.ok(idle.beatPulse < state.beatPulse);
});

test("extractSpectrumColumns maps FFT bins into normalized grid columns, freezes when paused, and decays when idle", () => {
  const sampleRate = 48000;
  const binCount = 512;
  const columnCount = 16;

  // Empty or silent input produces zeroed columns
  assert.deepEqual(
    extractSpectrumColumns(new Uint8Array(0), columnCount, sampleRate),
    Array(columnCount).fill(0),
  );

  const bassHeavy = makeFftBins(binCount, sampleRate, [
    { minHz: 45, maxHz: 180, value: 255 },
  ]);
  const bassCols = extractSpectrumColumns(bassHeavy, columnCount, sampleRate);
  assert.equal(bassCols.length, columnCount);
  assert.ok(
    bassCols[0] > 0.6 || bassCols[1] > 0.6,
    "Expected lower columns to light up for bass frequencies",
  );
  assert.equal(bassCols[columnCount - 1], 0);

  const highHeavy = makeFftBins(binCount, sampleRate, [
    { minHz: 2800, maxHz: 6000, value: 230 },
  ]);
  const highCols = extractSpectrumColumns(highHeavy, columnCount, sampleRate);
  assert.equal(highCols[0], 0);
  assert.ok(
    highCols[columnCount - 2] > 0.5 || highCols[columnCount - 1] > 0.5,
    "Expected upper columns to light up for high frequencies",
  );

  // analyzeAudioFrame exposes smoothed spectrumColumns that freeze on paused and decay on idle
  let state = createStageAudioAnalyzerState();
  state = analyzeAudioFrame(state, {
    bins: bassHeavy,
    dtSec: 0.03,
    sampleRate,
    mode: "playing",
    spectrumColumnCount: columnCount,
  });
  assert.equal(state.spectrumColumns.length, columnCount);
  assert.ok(state.spectrumColumns[0] > 0.2 || state.spectrumColumns[1] > 0.2);

  const paused = analyzeAudioFrame(state, {
    bins: new Uint8Array(binCount),
    dtSec: 0.08,
    sampleRate,
    mode: "paused",
    spectrumColumnCount: columnCount,
  });
  assert.deepEqual(paused.spectrumColumns, state.spectrumColumns);

  const idle = analyzeAudioFrame(state, {
    bins: bassHeavy,
    dtSec: 0.08,
    sampleRate,
    mode: "idle",
    spectrumColumnCount: columnCount,
  });
  assert.ok(idle.spectrumColumns[0] <= state.spectrumColumns[0]);

  // Tolerates stale HMR state objects missing spectrumColumns without throwing
  const staleState = {
    ...createStageAudioAnalyzerState(),
    spectrumColumns: undefined as unknown as readonly number[],
  };
  const recovered = analyzeAudioFrame(staleState, {
    bins: bassHeavy,
    dtSec: 0,
    sampleRate,
    mode: "idle",
  });
  assert.deepEqual(recovered.spectrumColumns, []);
});
