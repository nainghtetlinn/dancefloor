import assert from "node:assert/strict";
import test from "node:test";
import { trimAudioToWav } from "./audio-trim";

// --- WAV header helpers ---
function readUint32LE(view: DataView, offset: number): number {
  return view.getUint32(offset, true);
}
function readUint16LE(view: DataView, offset: number): number {
  return view.getUint16(offset, true);
}
function readString(view: DataView, offset: number, length: number): string {
  let s = "";
  for (let i = 0; i < length; i++) {
    s += String.fromCharCode(view.getUint8(offset + i));
  }
  return s;
}

test("trimAudioToWav truncates mono audio at exact sample boundary", () => {
  const sampleRate = 44100;
  const totalSamples = 44100; // 1 second of audio
  const channel = new Float32Array(totalSamples);
  // Fill with a ramp: 0, 1/totalSamples, 2/totalSamples, ...
  for (let i = 0; i < totalSamples; i++) {
    channel[i] = i / totalSamples;
  }

  // Trim to 0.5 seconds → expect 22050 samples
  const endTime = 0.5;
  const result = trimAudioToWav([channel], sampleRate, endTime);
  const view = new DataView(result);

  // Valid RIFF header
  assert.equal(readString(view, 0, 4), "RIFF");
  assert.equal(readString(view, 8, 4), "WAVE");
  assert.equal(readString(view, 12, 4), "fmt ");
  assert.equal(readString(view, 36, 4), "data");

  // Channel count
  const numChannels = readUint16LE(view, 22);
  assert.equal(numChannels, 1);

  // Sample rate
  assert.equal(readUint32LE(view, 24), sampleRate);

  // Bits per sample
  assert.equal(readUint16LE(view, 34), 16);

  // Data chunk size = numSamples × numChannels × 2 bytes
  const expectedSamples = Math.floor(endTime * sampleRate); // 22050
  const expectedDataSize = expectedSamples * 1 * 2;
  assert.equal(readUint32LE(view, 40), expectedDataSize);

  // Total file size = 44 header + data
  assert.equal(result.byteLength, 44 + expectedDataSize);

  // RIFF chunk size = file size - 8
  assert.equal(readUint32LE(view, 4), result.byteLength - 8);
});

test("trimAudioToWav interleaves stereo channels correctly", () => {
  const sampleRate = 8000;
  const totalSamples = 8000; // 1 second
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);
  // Left channel: all 0.5, Right channel: all -0.5
  left.fill(0.5);
  right.fill(-0.5);

  const endTime = 0.25; // 2000 samples
  const result = trimAudioToWav([left, right], sampleRate, endTime);
  const view = new DataView(result);

  const numChannels = readUint16LE(view, 22);
  assert.equal(numChannels, 2);

  const expectedSamples = Math.floor(endTime * sampleRate); // 2000
  const expectedDataSize = expectedSamples * 2 * 2; // 2 channels × 2 bytes
  assert.equal(readUint32LE(view, 40), expectedDataSize);

  // Verify interleaving: first pair should be left sample then right sample
  // 0.5 as 16-bit PCM: Math.round(0.5 * 32767) = 16384 (0x4000)
  // -0.5 as 16-bit PCM: Math.round(-0.5 * 32768) = -16384 (0xC000 as signed)
  const firstLeft = view.getInt16(44, true);
  const firstRight = view.getInt16(46, true);
  assert.equal(firstLeft, Math.round(0.5 * 32767));
  assert.equal(firstRight, Math.round(-0.5 * 32768));
});

test("trimAudioToWav returns full audio when endTime >= decoded duration", () => {
  const sampleRate = 1000;
  const totalSamples = 1000; // 1 second
  const channel = new Float32Array(totalSamples);
  channel.fill(0.25);

  // endTime equals duration
  const result = trimAudioToWav([channel], sampleRate, 1.0);
  const view = new DataView(result);
  const dataSize = readUint32LE(view, 40);
  assert.equal(dataSize, totalSamples * 1 * 2);

  // endTime exceeds duration
  const result2 = trimAudioToWav([channel], sampleRate, 5.0);
  const view2 = new DataView(result2);
  assert.equal(readUint32LE(view2, 40), totalSamples * 1 * 2);
});

test("trimAudioToWav returns full audio when endTime <= 0", () => {
  const sampleRate = 1000;
  const totalSamples = 500;
  const channel = new Float32Array(totalSamples);
  channel.fill(0.1);

  const result = trimAudioToWav([channel], sampleRate, 0);
  const view = new DataView(result);
  assert.equal(readUint32LE(view, 40), totalSamples * 1 * 2);

  const result2 = trimAudioToWav([channel], sampleRate, -1);
  const view2 = new DataView(result2);
  assert.equal(readUint32LE(view2, 40), totalSamples * 1 * 2);
});

test("trimAudioToWav clamps out-of-range PCM samples and handles NaN", () => {
  const sampleRate = 1000;
  const channel = new Float32Array([1.5, -1.8, Number.NaN, 0]);
  const result = trimAudioToWav([channel], sampleRate, 1);
  const view = new DataView(result);

  assert.equal(view.getInt16(44, true), 32767);
  assert.equal(view.getInt16(46, true), -32768);
  assert.equal(view.getInt16(48, true), 0);
  assert.equal(view.getInt16(50, true), 0);
});

test("trimAudioToWav interleaves multi-channel (>2) audio and writes valid WAV metadata", () => {
  const sampleRate = 48000;
  const ch0 = new Float32Array([0.25, 0.25, 0.25, 0.25]);
  const ch1 = new Float32Array([-0.25, -0.25, -0.25, -0.25]);
  const ch2 = new Float32Array([0.5, 0.5, 0.5, 0.5]);
  const ch3 = new Float32Array([-0.5, -0.5, -0.5, -0.5]);

  // 2 frames at 48000 Hz => 2 / 48000 seconds
  const result = trimAudioToWav([ch0, ch1, ch2, ch3], sampleRate, 2 / 48000);
  const view = new DataView(result);

  assert.equal(readUint16LE(view, 22), 4);
  assert.equal(readUint32LE(view, 24), 48000);
  assert.equal(readUint32LE(view, 28), 48000 * 4 * 2);
  assert.equal(readUint16LE(view, 32), 4 * 2);
  assert.equal(readUint32LE(view, 40), 2 * 4 * 2);
  assert.equal(result.byteLength, 44 + 16);

  assert.equal(view.getInt16(44, true), Math.round(0.25 * 32767));
  assert.equal(view.getInt16(46, true), Math.round(-0.25 * 32768));
  assert.equal(view.getInt16(48, true), Math.round(0.5 * 32767));
  assert.equal(view.getInt16(50, true), Math.round(-0.5 * 32768));
});

test("trimAudioToWav handles non-finite endTime, zero-sample channels, and invalid inputs", () => {
  const channel = new Float32Array([0.1, 0.2, 0.3]);

  const nanResult = trimAudioToWav([channel], 1000, Number.NaN);
  assert.equal(readUint32LE(new DataView(nanResult), 40), 3 * 2);

  const infResult = trimAudioToWav([channel], 1000, Number.POSITIVE_INFINITY);
  assert.equal(readUint32LE(new DataView(infResult), 40), 3 * 2);

  const emptySamples = trimAudioToWav([new Float32Array(0)], 44100, 1);
  assert.equal(emptySamples.byteLength, 44);
  assert.equal(readUint32LE(new DataView(emptySamples), 40), 0);

  assert.throws(() => trimAudioToWav([], 44100, 1), RangeError);
  assert.throws(() => trimAudioToWav([channel], 0, 1), RangeError);
});
